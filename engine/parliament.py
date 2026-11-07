"""Explicit parliamentary seats; no voting, confidence or coalition rules implied."""
from copy import deepcopy


def definition(scenario):
    return scenario.get('parliaments', {})


def initialize_parliament(scenario):
    return {'seats': {cid: {pid: party['initial_seats'] for pid, party in chamber['parties'].items()}
                      for cid, chamber in definition(scenario).items()}}


def validate_parliament_definition(scenario):
    errors = []
    countries = {c['id'] for c in scenario['countries']}
    for cid, chamber in definition(scenario).items():
        if cid not in countries:
            errors.append('parliaments: existing country required')
        if type(chamber['total_seats']) is not int or any(type(p['initial_seats']) is not int for p in chamber['parties'].values()):
            errors.append('parliaments: strict integer seat counts required')
        if sum(p['initial_seats'] for p in chamber['parties'].values()) != chamber['total_seats']:
            errors.append('parliaments: initial seats must exactly fill chamber')
        names = [p['name'].strip().casefold() for p in chamber['parties'].values()]
        if not chamber['title'].strip() or any(not name for name in names) or len(set(names)) != len(names):
            errors.append('parliaments: nonblank title and distinct nonblank party names required')
    return errors


def validate_parliament(state):
    actual = state['parliament']['seats']
    errors = []
    if any(type(value) is not int for parties in actual.values() for value in parties.values()):
        errors.append('parliament: strict integer seat counts required')
    if actual != initialize_parliament(state['scenario'])['seats']:
        errors.append('parliament: exact configured representation required; elections/transfers not implemented')
    return errors


def parliament_report(state):
    """Pure arithmetic, not a confidence test or constitutional voting threshold."""
    countries = {}
    for cid, chamber in definition(state['scenario']).items():
        total, seats = chamber['total_seats'], state['parliament']['seats'][cid]
        threshold = total // 2 + 1
        countries[cid] = {'title': chamber['title'], 'total_seats': total,
                          'over_half_seats': threshold,
                          'parties': {pid: {'name': party['name'], 'seats': seats[pid],
                                            'missing_to_over_half': max(0, threshold - seats[pid]),
                                            'over_half': seats[pid] >= threshold}
                                      for pid, party in chamber['parties'].items()}}
    return deepcopy({'day': state['clock']['days_elapsed'], 'date': state['clock']['date'], 'countries': countries})
