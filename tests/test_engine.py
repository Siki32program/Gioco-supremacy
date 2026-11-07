import copy
import hashlib
import json
import tempfile
import subprocess
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

from jsonschema import Draft202012Validator

from engine.core import (
    STATE_SCHEMA, advance_elapsed, create_state, draw_u32, set_paused,
    set_speed, step_days, validate_state,
)
from engine.persistence import load_game, save_game
from tools.validate_scenario import ROOT, load_json


class EngineTests(unittest.TestCase):
    def setUp(self):
        self.scenario = load_json(ROOT / 'data/scenarios/synthetic-v2.json')
        self.state = create_state(self.scenario, 'ALBA', seed=42)

    def test_state_schema_and_initial_state(self):
        Draft202012Validator.check_schema(load_json(STATE_SCHEMA))
        self.assertEqual(validate_state(self.state), [])
        self.assertTrue(self.state['clock']['paused'])
        self.assertEqual(self.state['control']['countries']['BRUMA']['government'],
                         self.scenario['countries'][1]['reference_government'])

    def test_initialization_does_not_alias_scenario(self):
        self.state['scenario']['name'] = 'changed'
        self.assertNotEqual(self.state['scenario']['name'], self.scenario['name'])

    def test_pause_discards_wall_time_without_catchup(self):
        self.assertEqual(advance_elapsed(self.state, 100000), self.state)
        state = advance_elapsed(set_paused(self.state, False), 4500)
        paused = set_paused(state, True)
        self.assertEqual(advance_elapsed(paused, 99999), paused)
        self.assertEqual(set_paused(paused, False)['clock']['days_elapsed'], 1)

    def test_all_speeds_exact_thresholds(self):
        for speed, duration in ((1, 4500), (2, 2500), (3, 1000)):
            with self.subTest(speed=speed):
                state = set_speed(set_paused(self.state, False), speed)
                before = advance_elapsed(state, duration - 1)
                self.assertEqual(before['clock']['days_elapsed'], 0)
                after = advance_elapsed(before, 1)
                self.assertEqual(after['clock']['days_elapsed'], 1)
                self.assertEqual(after['clock']['progress_units'], 0)

    def test_elapsed_partition_invariance(self):
        state = set_paused(self.state, False)
        combined = advance_elapsed(state, 123456)
        split = state
        for milliseconds in (1, 2000, 30000, 91455):
            split = advance_elapsed(split, milliseconds)
        self.assertEqual(split, combined)

    def test_speed_change_preserves_progress(self):
        half = advance_elapsed(set_paused(self.state, False), 2250)
        state = advance_elapsed(set_speed(half, 3), 500)
        self.assertEqual(state['clock']['days_elapsed'], 1)
        self.assertEqual(state['clock']['progress_units'], 0)

    def test_leap_day(self):
        state = step_days(self.state, 59)
        self.assertEqual(state['clock']['date'], '2000-02-29')
        self.assertEqual(step_days(state)['clock']['date'], '2000-03-01')

    def test_year_transition(self):
        self.assertEqual(step_days(self.state, 366)['clock']['date'], '2001-01-01')

    def test_headless_step_is_explicitly_independent_of_pause(self):
        self.assertTrue(self.state['clock']['paused'])
        state = step_days(self.state, 10)
        self.assertEqual(state['clock']['days_elapsed'], 10)
        self.assertTrue(state['clock']['paused'])

    def test_calendar_overflow_leaves_input_unchanged(self):
        before = copy.deepcopy(self.state)
        with self.assertRaises(ValueError):
            step_days(self.state, 10**30)
        self.assertEqual(self.state, before)

    def test_pure_transitions(self):
        before = copy.deepcopy(self.state)
        set_paused(self.state, False)
        set_speed(self.state, 2)
        step_days(self.state)
        draw_u32(self.state)
        self.assertEqual(self.state, before)

    def test_bad_parameters(self):
        for value in (-1, 1.5, True, '1'):
            with self.subTest(value=value):
                with self.assertRaises(ValueError):
                    advance_elapsed(self.state, value)
                with self.assertRaises(ValueError):
                    step_days(self.state, value)
        for value in (0, 4, True, 1.0):
            with self.assertRaises(ValueError):
                set_speed(self.state, value)
        with self.assertRaises(ValueError):
            set_paused(self.state, 1)
        for seed in (0, -1, 2**32, True, 1.0):
            with self.assertRaises(ValueError):
                create_state(self.scenario, 'ALBA', seed)

    def test_rng_known_vector(self):
        state = create_state(self.scenario, 'ALBA', 1)
        values = []
        for _ in range(5):
            state, value = draw_u32(state)
            values.append(value)
        self.assertEqual(values, [270369, 67634689, 2647435461, 307599695, 2398689233])
        self.assertEqual(state['rng']['draws'], 5)

    def test_rng_determinism_and_different_seeds(self):
        a, av = draw_u32(self.state)
        b, bv = draw_u32(self.state)
        self.assertEqual((a, av), (b, bv))
        _, cv = draw_u32(create_state(self.scenario, 'ALBA', 43))
        self.assertNotEqual(av, cv)

    def test_clock_does_not_consume_random_numbers(self):
        self.assertEqual(step_days(self.state, 1000)['rng'], self.state['rng'])

    def test_inconsistent_state_rejected(self):
        variants = []
        for section, field, value in (
            ('clock', 'date', '2000-01-03'),
            ('clock', 'progress_units', 45000),
            ('clock', 'days_elapsed', 0.0),
            ('rng', 'state', 0),
            ('rng', 'initial_seed', 42.0),
            ('rng', 'state', 123),
        ):
            state = copy.deepcopy(self.state)
            state[section][field] = value
            variants.append(state)
        state = copy.deepcopy(self.state)
        state['control']['countries']['BRUMA']['control'] = 'player'
        variants.append(state)
        state = copy.deepcopy(self.state)
        state['engine_version'] = 'future'
        variants.append(state)
        for state in variants:
            with self.subTest(state=state):
                self.assertTrue(validate_state(state))
                with self.assertRaises(ValueError):
                    step_days(state)

    def test_empty_and_scalar_states_rejected(self):
        for state in ({}, None, [], 'invalid'):
            self.assertTrue(validate_state(state))


class DemoTests(unittest.TestCase):
    def test_demo_matches_resumed_state(self):
        result = subprocess.run([sys.executable, '-m', 'engine.demo', '--days', '366'],
                                cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        report = json.loads(result.stdout)
        self.assertTrue(report['resume_matches_continuous'])
        self.assertEqual(report['date'], '2001-01-01')

    def test_demo_rejects_invalid_arguments(self):
        for arguments in (['--days', '-1'], ['--seed', '0'], ['--country', 'MISSING']):
            result = subprocess.run([sys.executable, '-m', 'engine.demo', *arguments],
                                    cwd=ROOT, capture_output=True, text=True)
            self.assertEqual(result.returncode, 1)
            self.assertIn('ERRORE', result.stderr)


class PersistenceTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.path = Path(self.directory.name) / 'save.json'
        self.state = create_state(load_json(ROOT / 'data/scenarios/synthetic-v2.json'), 'ALBA', 42)

    def test_roundtrip(self):
        save_game(self.state, self.path)
        self.assertEqual(load_game(self.path), self.state)

    def test_resumed_execution_matches_continuous(self):
        state = advance_elapsed(set_paused(self.state, False), 12345)
        state, _ = draw_u32(state)
        save_game(state, self.path)
        resumed = load_game(self.path)
        for milliseconds in (1, 5000, 2000):
            state = advance_elapsed(state, milliseconds)
            resumed = advance_elapsed(resumed, milliseconds)
            state, expected = draw_u32(state)
            resumed, actual = draw_u32(resumed)
            self.assertEqual(expected, actual)
        self.assertEqual(resumed, state)

    def test_canonical_save_is_byte_identical(self):
        save_game(self.state, self.path)
        before = self.path.read_bytes()
        save_game(dict(reversed(list(self.state.items()))), self.path)
        self.assertEqual(self.path.read_bytes(), before)

    def test_tampering_detected(self):
        save_game(self.state, self.path)
        envelope = json.loads(self.path.read_text())
        envelope['state']['clock']['days_elapsed'] = 1
        self.path.write_text(json.dumps(envelope))
        with self.assertRaisesRegex(ValueError, 'checksum mismatch'):
            load_game(self.path)

    def test_valid_checksum_does_not_bypass_validation(self):
        save_game(self.state, self.path)
        envelope = json.loads(self.path.read_text())
        envelope['state']['clock']['date'] = '2000-01-02'
        payload = json.dumps(envelope['state'], ensure_ascii=False, sort_keys=True,
                             separators=(',', ':')).encode()
        envelope['checksum'] = hashlib.sha256(payload).hexdigest()
        self.path.write_text(json.dumps(envelope))
        with self.assertRaisesRegex(ValueError, 'inconsistent'):
            load_game(self.path)

    def test_invalid_save_does_not_replace_existing_file(self):
        save_game(self.state, self.path)
        before = self.path.read_bytes()
        self.state['schema_version'] = 99
        with self.assertRaises(ValueError):
            save_game(self.state, self.path)
        self.assertEqual(self.path.read_bytes(), before)

    def test_replace_failure_preserves_file_and_removes_temp(self):
        save_game(self.state, self.path)
        before = self.path.read_bytes()
        with patch('engine.persistence.os.replace', side_effect=OSError('disk failure')):
            with self.assertRaises(OSError):
                save_game(step_days(self.state), self.path)
        self.assertEqual(self.path.read_bytes(), before)
        self.assertEqual(list(self.path.parent.glob('.regno-save-*')), [])

    def test_bad_envelopes(self):
        save_game(self.state, self.path)
        original = json.loads(self.path.read_text())
        for field, value in (('save_version', 2), ('save_version', True),
                             ('checksum_algorithm', 'md5'), ('checksum', 4),
                             ('checksum', 'z' * 64)):
            envelope = copy.deepcopy(original)
            envelope[field] = value
            self.path.write_text(json.dumps(envelope))
            with self.subTest(field=field, value=value):
                with self.assertRaises(ValueError):
                    load_game(self.path)
        for text in ('{}', 'null', '{', '{"a":1,"a":2}'):
            self.path.write_text(text)
            with self.assertRaises(ValueError):
                load_game(self.path)

    def test_missing_file(self):
        with self.assertRaises(FileNotFoundError):
            load_game(self.path)

    def test_nonfinite_state_cannot_be_saved(self):
        self.state['scenario']['provinces'][0]['stocks'][0]['amount'] = float('nan')
        with self.assertRaises(ValueError):
            save_game(self.state, self.path)
        self.assertFalse(self.path.exists())


if __name__ == '__main__':
    unittest.main()
