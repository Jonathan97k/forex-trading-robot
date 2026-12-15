import unittest

from quote_state import merge_spot_quote


class CTraderSpotQuoteTests(unittest.TestCase):
    def test_first_bid_then_ask_emits_complete_quote(self):
        bid, ask, quote = merge_spot_quote(None, None, 108765, 0, 5)
        self.assertIsNone(quote)
        bid, ask, quote = merge_spot_quote(bid, ask, 0, 108775, 5)
        self.assertEqual(quote, (1.08765, 1.08775))

    def test_first_ask_then_bid_emits_complete_quote(self):
        bid, ask, quote = merge_spot_quote(None, None, 0, 108775, 5)
        self.assertIsNone(quote)
        bid, ask, quote = merge_spot_quote(bid, ask, 108765, 0, 5)
        self.assertEqual(quote, (1.08765, 1.08775))

    def test_one_sided_update_retains_other_side(self):
        bid, ask, quote = merge_spot_quote(1.08765, 1.08775, 108770, 0, 5)
        self.assertEqual(quote, (1.08770, 1.08775))

    def test_crossed_quote_is_not_emitted(self):
        bid, ask, quote = merge_spot_quote(1.08765, 1.08775, 108800, 108790, 5)
        self.assertIsNone(quote)

    def test_invalid_digits_are_rejected(self):
        with self.assertRaises(ValueError):
            merge_spot_quote(None, None, 1, 1, 11)


if __name__ == "__main__":
    unittest.main()
