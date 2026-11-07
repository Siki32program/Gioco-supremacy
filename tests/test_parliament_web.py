import copy
import json
import threading
import unittest
from unittest.mock import patch
from tests import test_web as helpers
from engine.parliament import parliament_report
from web.server import DiagnosticServer,Handler


class ParliamentWebTests(unittest.TestCase):
    call=helpers.BrowserAdapterTests.call
    state=helpers.BrowserAdapterTests.state
    command=helpers.BrowserAdapterTests.command
    setUp=helpers.BrowserAdapterTests.setUp

    @classmethod
    def setUpClass(cls):
        cls.logging=patch.object(Handler,'log_message');cls.logging.start()
        cls.server=DiagnosticServer(('127.0.0.1',0),'diagnostic-parliament.json')
        cls.thread=threading.Thread(target=cls.server.serve_forever,daemon=True);cls.thread.start();cls.base=f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):cls.server.shutdown();cls.server.server_close();cls.thread.join();cls.logging.stop()

    def test_readonly_report_matches_engine_and_does_not_advance_or_spend(self):
        before=self.state()
        for _ in range(3):
            status,raw,_=self.call('/api/parliament');self.assertEqual(status,200)
            self.assertEqual(json.loads(raw),{'state':before,'parliament':parliament_report(before)})
            self.assertEqual(self.state(),before)
        self.assertEqual(self.call('/api/parliament',{})[0],404);self.assertEqual(self.state(),before)

    def test_no_confidence_election_seat_transfer_or_other_party_commands(self):
        before=self.state()
        for action in ('elect','vote_confidence','no_confidence','set_party_seats','form_coalition'):
            status,_,_=self.call('/api/command',{'action':action,'country_id':'ALBA','party_id':'PATTO_CIVICO','seats':100})
            self.assertEqual(status,400);self.assertEqual(self.state(),before)

    def test_free_premier_cycle_without_party_majority_and_checkpoint(self):
        before=self.state();status,raw,_=self.call('/api/prime-minister-preview',{'candidate_id':'LUCIA_FERRI'});self.assertEqual(status,200)
        after=self.command(action='appoint_prime_minister',candidate_id='LUCIA_FERRI',preview_basis=json.loads(raw)['basis'])
        self.assertEqual(before['parliament'],after['parliament']);self.assertEqual(before['politics'],after['politics'])
        status,raw,_=self.call('/api/premier-change-preview',{'action':'dismiss','candidate_id':None});self.assertEqual(status,200)
        after=self.command(action='change_prime_minister',change='dismiss',candidate_id=None,preview_basis=json.loads(raw)['basis'])
        self.assertEqual(before['parliament'],after['parliament'])
        status,saved,_=self.call('/api/export');self.assertEqual(status,200)
        self.command(action='step',days=8);status,raw,_=self.call('/api/import',json.loads(saved));self.assertEqual(status,200);self.assertEqual(json.loads(raw),after)
        self.assertEqual(self.command(action='reset')['parliament'],before['parliament'])

    def test_tampered_representation_rejected_and_other_session_isolated(self):
        before=self.state();status,raw,_=self.call('/api/export');self.assertEqual(status,200)
        envelope=json.loads(raw)
        # Re-encode a deliberately invalid seat transfer: persistence verifies schema/semantics too.
        from engine.persistence import encode_save
        bad=copy.deepcopy(before);bad['parliament']['seats']['ALBA']['PATTO_CIVICO']+=1;bad['parliament']['seats']['ALBA']['LEGA_SOCIALE']-=1
        with self.assertRaises(ValueError):encode_save(bad)
        envelope['state']['parliament']['seats']['ALBA']['PATTO_CIVICO']=100
        self.assertEqual(self.call('/api/import',envelope)[0],400);self.assertEqual(self.state(),before)
        self.command(action='step',days=8)
        from urllib.request import build_opener,HTTPCookieProcessor
        from http.cookiejar import CookieJar
        isolated=build_opener(HTTPCookieProcessor(CookieJar()))
        status,raw,_=self.call('/api/parliament',client=isolated);self.assertEqual(status,200)
        self.assertEqual(json.loads(raw)['state'],before)
