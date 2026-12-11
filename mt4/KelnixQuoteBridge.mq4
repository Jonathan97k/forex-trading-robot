// Kelnix Forex Arbitrage Scanner - MT4 quote bridge
// Read-only: forwards bid/ask observations. It does not place or close trades.
#property strict

input string BridgeUrl = "http://127.0.0.1:3000/api/bridge/quotes";
input string BridgeToken = "CHANGE_ME";
input string BrokerLabel = "TemplerFX";
input int SendEverySeconds = 1;
input int RequestTimeoutMs = 2500;

int OnInit()
{
   if(StringLen(BridgeToken) < 20 || BridgeToken == "CHANGE_ME")
   {
      Print("Set a strong BridgeToken before enabling the Kelnix bridge.");
      return(INIT_PARAMETERS_INCORRECT);
   }
   EventSetTimer(MathMax(1, SendEverySeconds));
   Print("Kelnix read-only quote bridge started for ", BrokerLabel, " / ", Symbol());
   return(INIT_SUCCEEDED);
}

void OnDeinit(const int reason)
{
   EventKillTimer();
}

void OnTimer()
{
   RefreshRates();
   double bid = MarketInfo(Symbol(), MODE_BID);
   double ask = MarketInfo(Symbol(), MODE_ASK);
   if(bid <= 0 || ask <= 0 || ask < bid) return;

   string body = StringFormat(
      "{\"broker\":\"%s\",\"symbol\":\"%s\",\"bid\":%.10f,\"ask\":%.10f,\"brokerTimeMs\":%I64d}",
      BrokerLabel, Symbol(), bid, ask, (long)TimeCurrent() * 1000
   );

   char data[];
   int length = StringToCharArray(body, data, 0, WHOLE_ARRAY, CP_UTF8);
   if(length > 0) ArrayResize(data, length - 1);

   char result[];
   string resultHeaders;
   string headers = "Content-Type: application/json\r\nAuthorization: Bearer " + BridgeToken + "\r\n";
   ResetLastError();
   int status = WebRequest("POST", BridgeUrl, headers, RequestTimeoutMs, data, result, resultHeaders);

   if(status == -1)
   {
      Print("Kelnix bridge WebRequest failed. Error ", GetLastError(),
            ". Add the bridge host to MT4: Tools > Options > Expert Advisors > Allow WebRequest.");
      return;
   }
   if(status != 200)
      Print("Kelnix bridge returned HTTP ", status, ": ", CharArrayToString(result));
}
