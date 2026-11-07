"""Headless diagnostic: prove continuous and saved/resumed execution agree."""
import argparse
import json
import sys
import tempfile
from pathlib import Path

from engine.core import advance_elapsed, create_state, draw_u32, set_paused, step_days
from engine.persistence import load_game, save_game
from tools.validate_scenario import ROOT, load_json


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--scenario', type=Path, default=ROOT / 'data/scenarios/diagnostic-ministerial-procurement.json')
    parser.add_argument('--country', default='ALBA')
    parser.add_argument('--seed', type=int, default=42)
    parser.add_argument('--days', type=int, default=365)
    args = parser.parse_args(argv)
    try:
        if args.days < 0:
            raise ValueError('days must be nonnegative')
        state = create_state(load_json(args.scenario), args.country, args.seed)
        # Include fractional clock progress and consumed RNG in the save.
        state = advance_elapsed(set_paused(state, False), 1234)
        state, _ = draw_u32(state)
        halfway = step_days(state, args.days // 2)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'checkpoint.json'
            save_game(halfway, path)
            resumed = step_days(load_game(path), args.days - args.days // 2)
        continuous = step_days(state, args.days)
        continuous, expected_draw = draw_u32(continuous)
        resumed, actual_draw = draw_u32(resumed)
        if resumed != continuous or actual_draw != expected_draw:
            raise ValueError('Deterministic resume check failed')
        print(json.dumps({
            'scenario_kind': state['scenario']['scenario_kind'],
            'days_elapsed': resumed['clock']['days_elapsed'],
            'date': resumed['clock']['date'],
            'progress_units': resumed['clock']['progress_units'],
            'rng_draws': resumed['rng']['draws'],
            'next_draw_verified': actual_draw,
            'resume_matches_continuous': True,
            'production_micro_units': resumed['production']['stocks'],
            'total_batches': resumed['production']['batches'],
            'primary_supply': resumed['supply'],
            'note': 'Produzione su fixture sintetica; mercato locale diagnostico, niente politica o campagna completa.',
        }, ensure_ascii=False, indent=2))
        return 0
    except (OSError, ValueError) as error:
        print(f'ERRORE: {error}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
