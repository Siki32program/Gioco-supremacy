import json
import threading
import unittest
from unittest.mock import patch
from tests import test_web as helpers
from web.server import DiagnosticServer,Handler


class CandidateProgramsWebTests(unittest.TestCase):
    call=helpers.BrowserAdapterTests.call
    state=helpers.BrowserAdapterTests.state
    command=helpers.BrowserAdapterTests.command
    setUp=helpers.BrowserAdapterTests.setUp

    @classmethod
    def setUpClass(cls):
        cls.logging=patch.object(Handler,'log_message');cls.logging.start()
        cls.server=DiagnosticServer(('127.0.0.1',0),'diagnostic-candidate-programs.json')
        cls.thread=threading.Thread(target=cls.server.serve_forever,daemon=True);cls.thread.start()
        cls.base=f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown();cls.server.server_close();cls.thread.join();cls.logging.stop()

    def preview(self,candidate='LUCIA_FERRI'):
        status,raw,_=self.call('/api/appointment-preview',{'portfolio_id':'ALBA_SUPPLY','candidate_id':candidate})
        self.assertEqual(status,200,raw);return json.loads(raw)

    def test_day_zero_delayed_effects_two_horizons_no_preview_commit(self):
        before=self.state();p=self.preview();self.assertEqual(before,self.state())
        self.assertEqual(p['comparison']['through_day'],1)
        later=p['comparison']['follow_up'];self.assertEqual((later['through_day'],later['days']),(8,8))
        self.assertEqual(later['baseline']['ministries']['ALBA_FOOD']['stocks']['FLOUR'],500000)
        self.assertEqual(later['proposed']['ministries']['ALBA_FOOD']['stocks']['FLOUR'],600000)
        self.assertEqual(p['capital_cost'],0);self.assertEqual(p['controls'],before['public_controls'])

    def test_preview_real_effect_apply_checkpoint_without_reset_or_refund(self):
        before=self.command(action='step',days=7);p=self.preview()
        self.assertEqual(p['state'],before);self.assertEqual(self.state(),before)
        self.assertEqual(p['comparison']['baseline']['ministries']['ALBA_FOOD']['spent'],0)
        self.assertEqual(p['comparison']['proposed']['ministries']['ALBA_FOOD']['spent'],35)
        after=self.command(action='appoint_minister',portfolio_id='ALBA_SUPPLY',candidate_id='LUCIA_FERRI',preview_basis=p['basis'])
        for k in before:
            if k!='cabinet':self.assertEqual(before[k],after[k])
        actual=self.command(action='step',days=1)
        self.assertEqual(actual['ministries']['ALBA_FOOD']['stocks'],p['comparison']['proposed']['ministries']['ALBA_FOOD']['stocks'])
        self.assertEqual(actual['treasury']['ALBA']['cash'],p['comparison']['proposed']['treasury']['ALBA']['cash'])
        status,save,_=self.call('/api/export');self.assertEqual(status,200)
        self.command(action='reset');status,raw,_=self.call('/api/import',json.loads(save));self.assertEqual(status,200);self.assertEqual(json.loads(raw),actual)

    def test_state_or_candidate_change_invalidates_both_forecasts_atomic(self):
        p=self.preview();before=self.command(action='step',days=1)
        status,_,_=self.call('/api/command',{'action':'appoint_minister','portfolio_id':'ALBA_SUPPLY','candidate_id':'LUCIA_FERRI','preview_basis':p['basis']})
        self.assertEqual(status,400);self.assertEqual(self.state(),before)
        p=self.preview();status,_,_=self.call('/api/command',{'action':'appoint_minister','portfolio_id':'ALBA_SUPPLY','candidate_id':'PAOLO_LAGO','preview_basis':p['basis']})
        self.assertEqual(status,400);self.assertEqual(self.state(),before)

    def test_request_cannot_override_programmes_caps_calendar_or_country(self):
        before=self.state()
        for body in ({'portfolio_id':'ALBA_SUPPLY','candidate_id':'LUCIA_FERRI','program':{'urgent':{'daily_budget':1000}}},
                     {'portfolio_id':'ALBA_SUPPLY','candidate_id':'LUCIA_FERRI','days':3650},
                     {'portfolio_id':'ALBA_SUPPLY','candidate_id':'IRIS_NEVE'},
                     {'portfolio_id':False,'candidate_id':'LUCIA_FERRI'}):
            status,_,_=self.call('/api/appointment-preview',body);self.assertEqual(status,400);self.assertEqual(self.state(),before)
        status,_,_=self.call('/api/appointment-preview',{'portfolio_id':'ALBA_SUPPLY','candidate_id':'LUCIA_FERRI'},headers={'X-Regno-Client':'wrong'})
        self.assertEqual(status,403);self.assertEqual(self.state(),before)
