"""Versioned portable JSON saves; integrity checksum is not authentication."""
import hashlib
import hmac
import json
import os
import tempfile
from pathlib import Path

from engine.core import validate_state
from tools.validate_scenario import load_json


def _canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True,
                      separators=(',', ':'), allow_nan=False).encode('utf-8')


def _require(state):
    errors = validate_state(state)
    if errors:
        raise ValueError('Invalid saved state:\n' + '\n'.join(errors))


def encode_save(state):
    """Portable envelope bytes shared by file saves and browser export."""
    _require(state)
    payload = _canonical(state)
    envelope = {'save_version': 1, 'checksum_algorithm': 'sha256',
                'checksum': hashlib.sha256(payload).hexdigest(), 'state': state}
    return _canonical(envelope) + b'\n'

def save_game(state, path):
    """Validate before writing; replace destination atomically in same directory."""
    encoded = encode_save(state)
    path = Path(path)
    temporary = None
    try:
        # Parent must exist; do not create directories implicitly on import/export.
        with tempfile.NamedTemporaryFile(dir=path.parent, prefix='.regno-save-',
                                         suffix='.tmp', delete=False) as handle:
            temporary = Path(handle.name)
            handle.write(encoded)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def load_game(path):
    return decode_save(load_json(path))


def decode_save(envelope):
    """Validate an already parsed envelope; caller owns the returned state."""
    expected = {'save_version', 'checksum_algorithm', 'checksum', 'state'}
    if not isinstance(envelope, dict) or set(envelope) != expected:
        raise ValueError('Invalid save envelope')
    if type(envelope['save_version']) is not int or envelope['save_version'] != 1:
        raise ValueError('Unsupported save version; no migration available')
    if envelope['checksum_algorithm'] != 'sha256':
        raise ValueError('Unsupported checksum algorithm')
    checksum = envelope['checksum']
    if (not isinstance(checksum, str) or len(checksum) != 64
            or any(char not in '0123456789abcdef' for char in checksum)):
        raise ValueError('Invalid checksum format')
    actual = hashlib.sha256(_canonical(envelope['state'])).hexdigest()
    if not hmac.compare_digest(checksum, actual):
        raise ValueError('Save checksum mismatch')
    _require(envelope['state'])
    return envelope['state']
