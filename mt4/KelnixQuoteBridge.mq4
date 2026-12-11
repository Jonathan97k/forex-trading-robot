// Kelnix Universal Broker Bridge - MT4
// Read-only tick collector. No order placement or account modification.
#property strict

input string BridgeUrl = "http://127.0.0.1:3000/api/bridge/quotes/batch";
input string HeartbeatUrl = "http://127.0.0.1:3000/api/connectors/heartbeat";
input string BridgeToken = "CHANGE_ME";
input string BrokerLabel = "MyBroker";
input int FlushIntervalMs = 250;
input int BatchSize = 100;
input int RequestTimeoutMs = 2500;

#define BUFFER_CAPACITY 5000
#define MAX_BATCH_SIZE 500

struct QuoteRecord
{
   string symbol;
   double bid;
   double ask;
   long brokerTimeMs;
};

QuoteRecord QuoteBuffer[BUFFER_CAPACITY];
int BufferHead = 0;
int BufferCount = 0;
long DroppedTicks = 0;
long LastReportedDrops = 0;
datetime LastHeartbeatTime = 0;

string SafeJsonLabel(string value)
{
   string result = "";
   for(int i = 0; i < StringLen(value); i++)
   {
      int ch = StringGetCharacter(value, i);
      if((ch >= 48 && ch <= 57) || (ch >= 65 && ch <= 90) ||
         (ch >= 97 && ch <= 122) || ch == 32 || ch == 45 ||
         ch == 46 || ch == 95)
         result += StringSubstr(value, i, 1);
      else
         result += "_";
   }
   return result;
}

void EnqueueTick(string symbol, double bid, double ask, long brokerTimeMs)
{
   if(bid <= 0 || ask <= 0 || ask < bid) return;

   if(BufferCount >= BUFFER_CAPACITY)
   {
      BufferHead = (BufferHead + 1) % BUFFER_CAPACITY;
      BufferCount--;
      DroppedTicks++;
   }

   int tail = (BufferHead + BufferCount) % BUFFER_CAPACITY;
   QuoteBuffer[tail].symbol = symbol;
   QuoteBuffer[tail].bid = bid;
   QuoteBuffer[tail].ask = ask;
   QuoteBuffer[tail].brokerTimeMs = brokerTimeMs;
   BufferCount++;
}

int OnInit()
{
   if(StringLen(BridgeToken) < 20 || BridgeToken == "CHANGE_ME")
   {
      Print("Set a strong BridgeToken before enabling the Kelnix bridge.");
      return(INIT_PARAMETERS_INCORRECT);
   }
   if(BatchSize < 1 || BatchSize > MAX_BATCH_SIZE || FlushIntervalMs < 100)
   {
      Print("BatchSize must be 1-500 and FlushIntervalMs must be at least 100.");
      return(INIT_PARAMETERS_INCORRECT);
   }
   EventSetMillisecondTimer(FlushIntervalMs);
   Print("Kelnix MT4 buffered tick bridge started for ", BrokerLabel,
         " / ", Symbol(), ". Buffer capacity: ", BUFFER_CAPACITY);
   return(INIT_SUCCEEDED);
}

void OnDeinit(const int reason)
{
   EventKillTimer();
}

void OnTick()
{
   RefreshRates();
   double bid = MarketInfo(Symbol(), MODE_BID);
   double ask = MarketInfo(Symbol(), MODE_ASK);
   // MT4 exposes server time at second precision; do not represent it as
   // millisecond-accurate. It is only a coarse provider timestamp.
   long brokerTimeMs = (long)TimeCurrent() * 1000;
   EnqueueTick(Symbol(), bid, ask, brokerTimeMs);
}

void SendConnectorHeartbeat()
{
   datetime now = TimeLocal();
   if(LastHeartbeatTime != 0 && now - LastHeartbeatTime < 15) return;
   LastHeartbeatTime = now;
   string body = "{\"adapterId\":\"mt4-bridge\",\"broker\":\"" + SafeJsonLabel(BrokerLabel) + "\"}";
   char data[];
   int length = StringToCharArray(body, data, 0, WHOLE_ARRAY, CP_UTF8);
   if(length > 0) ArrayResize(data, length - 1);
   char result[];
   string resultHeaders;
   string headers = "Content-Type: application/json\r\nAuthorization: Bearer " + BridgeToken + "\r\n";
   ResetLastError();
   int status = WebRequest("POST", HeartbeatUrl,
      headers, RequestTimeoutMs, data, result, resultHeaders);
   if(status != 200 && status != -1)
      Print("Kelnix connector heartbeat returned HTTP ", status, ".");
}

void OnTimer()
{
   SendConnectorHeartbeat();
   if(BufferCount <= 0) return;

   int sendCount = BufferCount;
   if(sendCount > BatchSize) sendCount = BatchSize;
   string broker = SafeJsonLabel(BrokerLabel);
   string body = "{\"adapterId\":\"mt4-bridge\",\"broker\":\"" + broker + "\",\"quotes\":[";
   for(int i = 0; i < sendCount; i++)
   {
      int index = (BufferHead + i) % BUFFER_CAPACITY;
      if(i > 0) body += ",";
      body += StringFormat(
         "{\"symbol\":\"%s\",\"bid\":%.10f,\"ask\":%.10f,\"brokerTimeMs\":%I64d}",
         SafeJsonLabel(QuoteBuffer[index].symbol),
         QuoteBuffer[index].bid,
         QuoteBuffer[index].ask,
         QuoteBuffer[index].brokerTimeMs
      );
   }
   body += "]}";

   char data[];
   int length = StringToCharArray(body, data, 0, WHOLE_ARRAY, CP_UTF8);
   if(length > 0) ArrayResize(data, length - 1);

   char result[];
   string resultHeaders;
   string headers = "Content-Type: application/json\r\nAuthorization: Bearer " + BridgeToken + "\r\n";
   ResetLastError();
   int status = WebRequest("POST", BridgeUrl, headers, RequestTimeoutMs, data, result, resultHeaders);

   if(status == 200)
   {
      BufferHead = (BufferHead + sendCount) % BUFFER_CAPACITY;
      BufferCount -= sendCount;
   }
   else if(status == -1)
   {
      Print("Kelnix batch upload failed. Error ", GetLastError(),
            ". Add the bridge host to MT4: Tools > Options > Expert Advisors > Allow WebRequest. Buffered ticks retained.");
   }
   else
   {
      Print("Kelnix batch endpoint returned HTTP ", status,
            ": ", CharArrayToString(result), ". Buffered ticks retained.");
   }

   if(DroppedTicks != LastReportedDrops)
   {
      Print("WARNING: Kelnix tick buffer overflow dropped ", DroppedTicks - LastReportedDrops,
            " ticks since last report. Total dropped: ", DroppedTicks);
      LastReportedDrops = DroppedTicks;
   }
}
