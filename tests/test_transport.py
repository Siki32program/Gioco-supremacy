import copy
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path
from engine.core import create_state, step_days, validate_state, advance_elapsed, set_paused
from engine.transport import dispatch
from engine.production import SCALE
from engine.persistence import save_game, load_game
from tools.validate_scenario import ROOT, load_json


class TransportTests(unittest.TestCase):
    def setUp(self):
        self.scenario=load_json(ROOT/'data/scenarios/synthetic-v2.json')
        self.state=create_state(self.scenario,'ALBA',42)

    def send(self,state=None,amount=5,origin='ALBA_NORD',destination='ALBA_SUD',resource='GRAIN'):
        return dispatch(state or self.state,origin,destination,resource,amount)

    def test_dispatch_debits_and_places_in_transit(self):
        state=self.send()
        self.assertEqual(state['production']['stocks']['ALBA_NORD']['GRAIN'],95000000)
        self.assertEqual(state['production']['stocks']['ALBA_SUD']['GRAIN'],0)
        self.assertEqual(state['transport']['orders'][0]['quantity'],5000000)
        self.assertEqual(validate_state(state),[])
        self.assertEqual(self.state['production']['stocks']['ALBA_NORD']['GRAIN'],100000000)

    def test_arrives_exactly_after_two_days_and_never_twice(self):
        state=step_days(self.send())
        self.assertEqual(state['production']['stocks']['ALBA_SUD']['GRAIN'],0)
        state=step_days(state)
        self.assertEqual(state['production']['stocks']['ALBA_SUD']['GRAIN'],5000000)
        self.assertEqual(state['transport']['orders'][0]['status'],'delivered')
        state=step_days(state,30)
        self.assertEqual(state['production']['stocks']['ALBA_SUD']['GRAIN'],5000000)
        self.assertEqual(validate_state(state),[])

    def test_capacity_shared_for_same_resource_and_direction(self):
        state=self.send(amount=6)
        state=self.send(state,amount=4)
        with self.assertRaises(ValueError):self.send(state,amount='0.000001')
        state=step_days(state)
        self.assertEqual(self.send(state,amount=10)['transport']['orders'][-1]['quantity'],10 * SCALE)

    def test_opposite_direction_shares_capacity(self):
        state=step_days(self.send(amount=10),2)
        state=self.send(state,amount=6,origin='ALBA_SUD',destination='ALBA_NORD')
        with self.assertRaises(ValueError):self.send(state,amount=5)
        self.assertEqual(validate_state(state),[])

    def test_resource_capacities_do_not_mix_units(self):
        state=self.send(amount=10)
        state=self.send(state,resource='ENERGY',amount=8)
        self.assertEqual(len(state['transport']['orders']),2)

    def test_invalid_amounts(self):
        for amount in (0,-1,True,'NaN','Infinity','0.0000001',{},11):
            with self.subTest(amount=amount),self.assertRaises(ValueError):self.send(amount=amount)

    def test_insufficient_stock(self):
        with self.assertRaises(ValueError):self.send(resource='FLOUR')

    def test_route_permissions_and_references(self):
        for origin,destination,resource in [('UNKNOWN','ALBA_SUD','GRAIN'),('ALBA_NORD','ALBA_NORD','GRAIN'),('ALBA_NORD','BRUMA_CENTRO','GRAIN'),('ALBA_SUD','BRUMA_CENTRO','GRAIN'),('ALBA_NORD','ALBA_SUD','UNKNOWN')]:
            with self.subTest(origin=origin,destination=destination),self.assertRaises(ValueError):self.send(origin=origin,destination=destination,resource=resource)

    def test_six_digit_precision(self):
        state=self.send(amount='0.000001')
        self.assertEqual(state['transport']['orders'][0]['quantity'],1)
        self.assertEqual(validate_state(step_days(state,2)),[])

    def test_save_resume_in_transit(self):
        state=step_days(self.send())
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)/'save.json';save_game(state,path)
            self.assertEqual(step_days(load_game(path),5),step_days(state,5))

    def test_partition_and_realtime_equivalence(self):
        state=self.send()
        self.assertEqual(step_days(state,4),step_days(step_days(state),3))
        real=advance_elapsed(set_paused(state,False),4*4500)
        self.assertEqual(real['production'],step_days(state,4)['production'])
        self.assertEqual(real['transport'],step_days(state,4)['transport'])
        self.assertEqual(real['rng'],state['rng'])

    def test_paused_does_not_deliver(self):
        state=self.send();self.assertEqual(advance_elapsed(state,10000),state)

    def test_tampering_detected(self):
        original=self.send()
        for field,value in [('quantity',5000001),('status','delivered'),('arrival_day',1),('origin','UNKNOWN'),('id',2),('departure_day',1)]:
            state=copy.deepcopy(original);state['transport']['orders'][0][field]=value
            self.assertTrue(validate_state(state),(field,value))
        state=copy.deepcopy(original);state['transport']['next_id']=1
        self.assertTrue(validate_state(state))

    def test_conservation_with_production_and_in_transit(self):
        state=self.send(amount=10)
        for _ in range(30):
            p=state['production'];orders=state['transport']['orders']
            for r in ['GRAIN','ENERGY','FLOUR']:
                total=sum(v[r] for v in p['stocks'].values())+sum(o['quantity'] for o in orders if o['status']=='in_transit' and o['resource_id']==r)
                initial=sum(v[r] for v in self.state['production']['stocks'].values())
                expected=initial-sum(v[r] for v in p['consumed'].values())+sum(v[r] for v in p['produced'].values())
                self.assertEqual(total,expected)
            self.assertEqual(validate_state(state),[])
            state=step_days(state)

    def test_arrival_can_feed_production_same_day(self):
        # Move grain to a mill in the neighboring province; its opening grain is zero.
        south=self.scenario['provinces'][1]
        south['infrastructure']=copy.deepcopy(self.scenario['provinces'][0]['infrastructure'])
        south['production']=copy.deepcopy(self.scenario['provinces'][0]['production'])
        south['stocks']=[{'resource_id':'ENERGY','amount':5}]
        state=dispatch(create_state(self.scenario,'ALBA'),'ALBA_NORD','ALBA_SUD','GRAIN',5)
        self.assertEqual(step_days(state)['production']['batches']['ALBA_SUD']['MILLING'],0)
        state=step_days(state,2)
        self.assertEqual(state['production']['batches']['ALBA_SUD']['MILLING'],5)
        self.assertEqual(validate_state(state),[])

    def test_history_limit(self):
        state=self.send(amount=1)
        with patch('engine.transport.MAX_ORDERS',1),self.assertRaises(ValueError):self.send(state,amount=1)

    def test_calendar_overflow_rejected_before_debit(self):
        self.scenario['reference_date']='9999-12-30'
        state=create_state(self.scenario,'ALBA')
        with self.assertRaises(ValueError):self.send(state)
        self.assertEqual(state['transport']['orders'],[])

    def test_rejection_does_not_mutate(self):
        before=copy.deepcopy(self.state)
        with self.assertRaises(ValueError):self.send(amount=100)
        self.assertEqual(self.state,before)


if __name__=='__main__':unittest.main()
