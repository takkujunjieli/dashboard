import json
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from fetch_institutional import collect, ET


class InstitutionalTest(unittest.TestCase):
    def test_snapshot_history_and_failures(self):
        field = 'institutionsPercentHeld'

        def lookup(symbol):
            if symbol == 'BAD':
                raise ValueError()
            ratio = {'AMD': .73, 'BRK-B': 1.05, 'VOID': float('nan')}[symbol]
            return SimpleNamespace(major_holders=SimpleNamespace(
                index=[field], at={(field, 'Value'): ratio}))

        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'observations.json'
            path.write_text(json.dumps({'tickers': {'BAD': {'2026-12-10': .3}, 'AMD': {'2026-12-10': .7}}}))
            for _ in range(2):
                updated = collect(['BRK.B','AMD','VOID','BAD'], lookup, path,
                                  lambda: datetime(2026, 12, 19, 16, tzinfo=ET))
                self.assertEqual(updated, 2)
            data = json.loads(path.read_text())
            self.assertEqual(data['tickers']['AMD'], {'2026-12-10': .7, '2026-12-19': .73})
            self.assertEqual(data['tickers']['BRK.B'], {'2026-12-19': 1.05})
            self.assertEqual(data['tickers']['BAD'], {'2026-12-10': .3})
            self.assertNotIn('VOID', data['tickers'])
            self.assertEqual(set(data['errors']), {'BAD','VOID'})
