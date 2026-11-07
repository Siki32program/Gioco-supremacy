import json
import threading
import unittest
from unittest.mock import patch
from tests import test_web as helpers
from web.server import DiagnosticServer,Handler

class CommitmentWebTests(unittest.TestCase):
    call=helpers.BrowserAdapterTests.call
    state=helpers.BrowserAdapterTests.state
    command=helpers.BrowserAdapterTests.command
    setUp=helpers.BrowserAdapterTests.setUp
    @classmethod
    def setUpClass(cls):
        cls.logging=patch.object(Handler,'log_message');cls.logging.start();cls.server=DiagnosticServer(('127.0.0.1',0),'diagnostic-commitments.json');cls.thread=threading.Thread(target=cls.server.serve_forever,daemon=True);cls.thread.start();cls.base=f'http://127.0.0.1:{cls.server.server_port}'
    @classmethod
    def tearDownClass(cls):cls.server.shutdown();cls.server.server_close();cls.thread.join();cls.logging.stop()
    def ready(self):
        status,raw,_=self.call('/api/prime-minister-preview',{'candidate_id':'LUCIA_FERRI'});self.assertEqual(status,200)
        self.command(action='appoint_prime_minister',candidate_id='LUCIA_FERRI',preview_basis=json.loads(raw)['basis'])
        body={'parties':['LEGA_SOCIALE','UNIONE_TERRITORIALE'],'terms':{'SOCIAL_SUPPORT':'EXTENDED','LOGISTICS':'CONNECTED'}}
        before=self.state();status,raw,_=self.call('/api/coalition-preview',body);self.assertEqual(status,200);p=json.loads(raw);self.assertEqual(self.state(),before)
        self.assertEqual(p['coalition']['countries']['ALBA']['monitoring']['next_review_day'],7)
        return self.command(action='propose_coalition',**body,preview_basis=p['basis'])
    def report(self):
        before=self.state();status,raw,_=self.call('/api/coalition');self.assertEqual(status,200);self.assertEqual(self.state(),before);return json.loads(raw)['coalition']['countries']['ALBA']
    def test_daily_advance_warns_then_withdraws_without_confidence_or_premier_change(self):
        initial=self.ready();self.command(action='step',days=7);r=self.report();self.assertEqual(r['monitoring']['parties']['LEGA_SOCIALE']['status'],'warned');self.assertEqual(r['current_support_seats'],55)
        after=self.command(action='step',days=7);r=self.report();self.assertEqual(r['current_support_seats'],20);self.assertEqual(r['monitoring']['parties']['LEGA_SOCIALE']['withdrawn_day'],14)
        self.assertEqual(after['prime_minister'],initial['prime_minister']);self.assertEqual(after['cabinet'],initial['cabinet']);self.assertEqual(after['politics']['countries']['ALBA']['capital'],100)
    def test_save_mid_warning_restores_baselines_and_withdrawal_calendar(self):
        self.ready();warned=self.command(action='step',days=7);status,raw,_=self.call('/api/export');self.assertEqual(status,200);saved=json.loads(raw)
        end=self.command(action='step',days=7);self.command(action='reset');status,raw,_=self.call('/api/import',saved);self.assertEqual(status,200);self.assertEqual(json.loads(raw),warned)
        self.assertEqual(self.command(action='step',days=7),end)
    def test_no_force_status_threshold_override_or_foreign_monitor_command(self):
        before=self.ready()
        for action in ('set_support','withdraw_party','set_commitment_threshold','set_warning_day'):
            self.assertEqual(self.call('/api/command',{'action':action,'country_id':'ALBA','status':'supporting'})[0],400);self.assertEqual(self.state(),before)
        body={'parties':['LEGA_SOCIALE'],'terms':{'SOCIAL_SUPPORT':'EXTENDED','LOGISTICS':'CONNECTED'},'grace_days':999}
        self.assertEqual(self.call('/api/coalition-preview',body)[0],400);self.assertEqual(self.state(),before)
    def test_replacement_stops_old_reviews_without_deleting_observations(self):
        self.ready();warned=self.command(action='step',days=7);status,raw,_=self.call('/api/premier-change-preview',{'action':'replace','candidate_id':'ELENA_RIVA'});self.assertEqual(status,200)
        self.command(action='change_prime_minister',change='replace',candidate_id='ELENA_RIVA',preview_basis=json.loads(raw)['basis'])
        state=self.command(action='step',days=14);self.assertEqual(state['coalition'],warned['coalition']);r=self.report();self.assertEqual(r['current_support_seats'],0);self.assertIsNone(r['monitoring']['next_review_day'])
