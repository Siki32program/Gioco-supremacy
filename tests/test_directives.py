import copy
import tempfile
import unittest
from pathlib import Path

from engine.core import create_state, step_days, advance_elapsed, set_paused, validate_state
from engine.directives import set_directive, preview_day
from engine.persistence import load_game, save_game
from engine.transport import dispatch
from tools.validate_scenario import ROOT, load_json


class DirectiveTests(unittest.TestCase):
    def setUp(self):
        self.scenario = load_json(ROOT / 'data/scenarios/diagnostic-directives.json')
        self.state = create_state(self.scenario, 'ALBA', 42)

    def change(self, state=None, kind='manufacturing', line='MILLING', province='ALBA_NORD', enabled=True, priority=3):
        return set_directive(state or self.state, province, kind, line, enabled, priority)

    def test_defaults_preserve_original_priority_and_capacity(self):
        state = step_days(self.state)
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD'], {'MILLING':5, 'SECOND_MILLING':0})
        self.assertEqual(state['supply']['ALBA_IRON']['last_day_batches'], 2)
        self.assertEqual(validate_state(state), [])

    def test_manufacturing_pause_and_resume(self):
        stopped = self.change(enabled=False)
        state = step_days(stopped)
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['MILLING'], 0)
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['SECOND_MILLING'], 5)
        state = step_days(self.change(state, enabled=True))
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD']['MILLING'], 5)

    def test_disabled_lines_do_not_use_inputs_or_capacity(self):
        state = self.change(enabled=False)
        state = self.change(state, line='SECOND_MILLING', enabled=False)
        state = step_days(state)
        self.assertEqual(state['production']['stocks']['ALBA_NORD']['GRAIN'], 100000000)
        self.assertEqual(state['production']['stocks']['ALBA_NORD']['ENERGY'], 50000000)
        self.assertEqual(state['production']['produced']['ALBA_NORD']['FLOUR'], 0)

    def test_primary_pause_preserves_reserve_and_energy(self):
        state = self.change(kind='primary', line='ALBA_IRON', province='ALBA_SUD', enabled=False)
        state = step_days(state, 10)
        self.assertEqual(state['supply']['ALBA_IRON']['remaining'], 30000000)
        self.assertEqual(state['supply']['ALBA_IRON']['last_day_batches'], 0)
        self.assertEqual(state['production']['stocks']['ALBA_SUD']['ENERGY'], 6000000)
        state = self.change(state, kind='primary', line='ALBA_IRON', province='ALBA_SUD')
        self.assertEqual(step_days(state)['supply']['ALBA_IRON']['last_day_batches'], 2)

    def test_priority_changes_actual_allocation_not_capacity(self):
        state = step_days(self.change(line='SECOND_MILLING', priority=1))
        self.assertEqual(state['production']['last_day_batches']['ALBA_NORD'], {'MILLING':0, 'SECOND_MILLING':5})
        self.assertEqual(state['production']['stocks']['ALBA_NORD']['FLOUR'], 5000000)
        self.assertEqual(state['production']['stocks']['ALBA_NORD']['ENERGY'], 49250000)
        self.assertEqual(validate_state(state), [])

    def test_shared_primary_manufacturing_priority(self):
        source = self.scenario['primary_sources'][0]
        source.update(province_id='ALBA_NORD', required_infrastructure_ids=['MILL'])
        state = create_state(self.scenario, 'ALBA')
        default = step_days(state)
        self.assertEqual(default['supply']['ALBA_IRON']['last_day_batches'], 2)
        self.assertEqual(default['production']['last_day_batches']['ALBA_NORD']['MILLING'], 3)
        prioritized = step_days(self.change(state, priority=1))
        self.assertEqual(prioritized['supply']['ALBA_IRON']['last_day_batches'], 0)
        self.assertEqual(prioritized['production']['last_day_batches']['ALBA_NORD']['MILLING'], 5)
        self.assertEqual(validate_state(prioritized), [])

    def test_same_priority_uses_stable_kind_then_id(self):
        source = self.scenario['primary_sources'][0]
        source.update(province_id='ALBA_NORD', required_infrastructure_ids=['MILL'])
        state = create_state(self.scenario, 'ALBA')
        state = self.change(state, kind='primary', line='ALBA_IRON', priority=3)
        expected = step_days(state)
        self.scenario['provinces'][0]['production'].reverse()
        reordered = create_state(self.scenario, 'ALBA')
        reordered = self.change(reordered, kind='primary', line='ALBA_IRON', priority=3)
        actual = step_days(reordered)
        self.assertEqual(expected['production'], actual['production'])
        self.assertEqual(expected['supply'], actual['supply'])

    def test_changes_do_not_rewrite_historical_counters(self):
        state = step_days(self.state)
        before = copy.deepcopy(state['production'])
        changed = self.change(state, enabled=False, priority=1)
        self.assertEqual(changed['production'], before)
        self.assertEqual(validate_state(changed), [])
        next_day = step_days(changed)
        self.assertEqual(next_day['production']['batches']['ALBA_NORD']['MILLING'], 5)
        self.assertEqual(next_day['production']['last_day_batches']['ALBA_NORD']['MILLING'], 0)

    def test_repeated_command_is_idempotent_and_pure(self):
        before = copy.deepcopy(self.state)
        changed = self.change(priority=1)
        self.assertEqual(self.change(changed, priority=1), changed)
        self.assertEqual(self.state, before)
        self.assertEqual(changed['rng'], before['rng'])

    def test_invalid_arguments_leave_input_unchanged(self):
        before = copy.deepcopy(self.state)
        cases = [dict(priority=0), dict(priority=6), dict(priority=True), dict(priority=3.0),
                 dict(enabled=1), dict(kind='unknown'), dict(province='UNKNOWN'),
                 dict(line='UNKNOWN'), dict(line='ALBA_IRON'), dict(province=[])]
        for params in cases:
            with self.subTest(params=params), self.assertRaises(ValueError):
                self.change(**params)
        self.assertEqual(self.state, before)

    def test_foreign_line_is_read_only(self):
        province = self.scenario['provinces'][2]
        province['production'] = [{'recipe_id':'MILLING','batches_per_day_capacity':5}]
        province['infrastructure'] = [{'infrastructure_id':'MILL','capacity':5}]
        state = create_state(self.scenario, 'ALBA')
        with self.assertRaisesRegex(ValueError, 'interne'):
            self.change(state, province='BRUMA_CENTRO')
        state['directives']['BRUMA_CENTRO']['manufacturing']['MILLING']['priority'] = 1
        self.assertTrue(validate_state(state))

    def test_invalid_saved_settings_rejected(self):
        for field, value in [('priority',0),('priority',3.0),('enabled',1)]:
            state = copy.deepcopy(self.state)
            state['directives']['ALBA_NORD']['manufacturing']['MILLING'][field] = value
            self.assertTrue(validate_state(state))
        state = copy.deepcopy(self.state)
        state['directives']['ALBA_NORD']['manufacturing']['UNKNOWN'] = {'enabled':True,'priority':3}
        self.assertTrue(validate_state(state))
        state = copy.deepcopy(self.state)
        del state['directives']['ALBA_NORD']
        self.assertTrue(validate_state(state))

    def test_save_resume_preserves_choices_and_simulation(self):
        state = self.change(priority=5, enabled=False)
        state = self.change(state, line='SECOND_MILLING', priority=1)
        state = self.change(state, kind='primary', line='ALBA_IRON', province='ALBA_SUD', enabled=False)
        with tempfile.TemporaryDirectory() as d:
            path = Path(d)/'save.json'
            save_game(step_days(state, 3), path)
            self.assertEqual(step_days(load_game(path), 4), step_days(state, 7))

    def test_partition_and_realtime_equivalence_after_directive(self):
        state = self.change(line='SECOND_MILLING', priority=1)
        combined = step_days(state, 10)
        split = step_days(step_days(state, 4), 6)
        self.assertEqual(combined, split)
        realtime = advance_elapsed(set_paused(state, False), 45000)
        self.assertEqual(realtime['production'], combined['production'])
        self.assertEqual(realtime['supply'], combined['supply'])

    def test_preview_is_pure_and_matches_next_day(self):
        state = self.change(line='SECOND_MILLING', priority=1)
        before = copy.deepcopy(state)
        preview = preview_day(state)
        next_day = step_days(state)
        self.assertEqual(state, before)
        self.assertEqual(preview['date'], next_day['clock']['date'])
        self.assertEqual(preview['manufacturing'], next_day['production']['last_day_batches'])
        self.assertEqual(preview['primary']['ALBA_IRON'], next_day['supply']['ALBA_IRON']['last_day_batches'])
        for pid, stocks in state['production']['stocks'].items():
            for rid, quantity in stocks.items():
                self.assertEqual(preview['stocks_delta'][pid][rid], next_day['production']['stocks'][pid][rid]-quantity)
        self.assertEqual(preview_day(state), preview)

    def test_preview_obeys_disable_and_does_not_spend_resources(self):
        state = self.change(enabled=False)
        state = self.change(state, line='SECOND_MILLING', enabled=False)
        preview = preview_day(state)
        self.assertEqual(preview['manufacturing']['ALBA_NORD'], {'MILLING':0,'SECOND_MILLING':0})
        self.assertEqual(preview['stocks_delta']['ALBA_NORD']['ENERGY'], 0)
        self.assertEqual(state['production']['stocks']['ALBA_NORD']['ENERGY'], 50000000)

    def test_preview_includes_due_deliveries(self):
        self.scenario['provinces'][1]['stocks'] = []
        state = create_state(self.scenario, 'ALBA')
        state = dispatch(state, 'ALBA_NORD', 'ALBA_SUD', 'ENERGY', 1, 'ALBA_GRID')
        preview = preview_day(state)
        self.assertEqual(preview['primary']['ALBA_IRON'], 2)
        self.assertEqual(preview['stocks_delta']['ALBA_SUD']['ENERGY'], 600000)
        self.assertEqual(state['transport']['orders'][0]['status'], 'in_transit')

    def test_preview_calendar_overflow_is_non_mutating(self):
        self.scenario['reference_date'] = '9999-12-31'
        state = create_state(self.scenario, 'ALBA')
        before = copy.deepcopy(state)
        with self.assertRaises(ValueError):
            preview_day(state)
        self.assertEqual(state, before)

    def test_exhausted_and_disabled_source_preview_stays_zero(self):
        state = step_days(self.state, 20)
        preview = preview_day(state)
        self.assertEqual(preview['primary']['ALBA_IRON'], 0)
        state = self.change(state, kind='primary', line='ALBA_IRON', province='ALBA_SUD', enabled=False)
        self.assertEqual(preview_day(state)['primary']['ALBA_IRON'], 0)


if __name__ == '__main__':
    unittest.main()
