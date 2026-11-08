"""Same-origin diagnostic UI for the reference Python engine. No external assets."""
import argparse
import json
import secrets
import threading
import time
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from engine.core import advance_elapsed, create_state, set_paused, set_speed, step_days
from engine.market import trade, quote_trade
from engine.delivery_audit import delivery_audit_report
from engine.coalition import coalition_report, preview_coalition, propose_coalition
from engine.parliament import parliament_report
from engine.premier import appoint_prime_minister, preview_prime_minister, government_report, change_prime_minister, preview_premier_change
from engine.cabinet import appoint_minister, preview_appointment
from engine.politics import cancel_minister_decision, preview_minister_cancellation
from engine.public_controls import set_public_controls, preview_public_controls, public_control_basis
from engine.directives import set_directive, preview_day
from engine.transport import dispatch
from engine.persistence import decode_save, encode_save
from tools.validate_scenario import ROOT, load_json, parse_json

ASSETS = Path(__file__).parent / 'static'
MAX_BODY = 1_000_000
CLIENT_HEADER = 'diagnostic-v1'


class DiagnosticServer(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, address, scenario='diagnostic-public-freight.json'):
        self.sessions = {}
        self.lock = threading.RLock()
        self.scenario = load_json(ROOT / 'data/scenarios' / scenario)
        super().__init__(address, Handler)

    def session(self, cookie, explicit_token=None):
        now = time.monotonic()
        try:
            parsed = SimpleCookie(cookie or '')
            token = parsed['regno_session'].value if 'regno_session' in parsed else None
        except Exception:
            token = None
        token = explicit_token or token
        for key in list(self.sessions):
            if now - self.sessions[key]['seen'] > 3600:
                del self.sessions[key]
        if token not in self.sessions:
            if len(self.sessions) >= 128:
                oldest = min(self.sessions, key=lambda key: self.sessions[key]['seen'])
                del self.sessions[oldest]
            token = secrets.token_urlsafe(32)
            self.sessions[token] = {'state': create_state(self.scenario, 'ALBA', 42), 'seen': now}
        self.sessions[token]['seen'] = now
        return token, self.sessions[token]


class Handler(BaseHTTPRequestHandler):
    def reply(self, code, body, content_type='application/json; charset=utf-8', token=None):
        self.send_response(code)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'")
        if token:
            self.send_header('X-Regno-Session', token)
            self.send_header('Set-Cookie', f'regno_session={token}; HttpOnly; SameSite=Strict; Path=/')
        self.end_headers()
        self.wfile.write(body)

    def json_reply(self, code, value, token=None):
        self.reply(code, json.dumps(value, ensure_ascii=False, allow_nan=False).encode(), token=token)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path in ('/api/state', '/api/export', '/api/preview', '/api/government', '/api/parliament', '/api/coalition', '/api/delivery-audit'):
            with self.server.lock:
                token, session = self.server.session(self.headers.get('Cookie'), self.headers.get('X-Regno-Session'))
                if path == '/api/preview':
                    try:
                        self.json_reply(200, {'state': session['state'], 'preview': preview_day(session['state'])}, token)
                    except ValueError as error:
                        self.json_reply(400, {'error': str(error)[:1000]}, token)
                elif path == '/api/delivery-audit':
                    self.json_reply(200, {'state': session['state'], 'delivery_audit': delivery_audit_report(session['state'])}, token)
                elif path == '/api/coalition':
                    self.json_reply(200, {'state': session['state'], 'coalition': coalition_report(session['state'])}, token)
                elif path == '/api/parliament':
                    self.json_reply(200, {'state': session['state'], 'parliament': parliament_report(session['state'])}, token)
                elif path == '/api/government':
                    self.json_reply(200, {'state': session['state'], 'government': government_report(session['state'])}, token)
                elif path == '/api/export':
                    self.reply(200, encode_save(session['state']), token=token)
                else:
                    self.json_reply(200, session['state'], token)
            return
        assets = {'/': ('index.html', 'text/html; charset=utf-8'),
                  '/app.js': ('app.js', 'text/javascript; charset=utf-8'),
                  '/style.css': ('style.css', 'text/css; charset=utf-8')}
        if path not in assets:
            self.json_reply(404, {'error': 'Risorsa non trovata.'})
            return
        filename, kind = assets[path]
        self.reply(200, (ASSETS / filename).read_bytes(), kind)

    def do_POST(self):
        # Custom header + strict same-origin checks: no CORS permission/preflight.
        origin = self.headers.get('Origin')
        try:
            parsed = urlsplit(origin) if origin else None
        except ValueError:
            self.json_reply(403, {'error': 'Origine non valida.'})
            return
        if (self.headers.get('X-Regno-Client') != CLIENT_HEADER
                or (parsed and (parsed.scheme not in ('http', 'https')
                                or parsed.netloc != self.headers.get('Host')))):
            self.json_reply(403, {'error': 'Richiesta non autorizzata da questa pagina.'})
            return
        if self.headers.get('Content-Type', '').split(';')[0].strip() != 'application/json':
            self.json_reply(415, {'error': 'È richiesto JSON.'})
            return
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= MAX_BODY:
                self.json_reply(413, {'error': 'File o richiesta troppo grande (massimo 1 MB).'})
                return
            command = parse_json(self.rfile.read(length).decode('utf-8'))
            if not isinstance(command, dict):
                raise ValueError('Il comando deve essere un oggetto JSON.')
            path = urlsplit(self.path).path
            with self.server.lock:
                token, session = self.server.session(self.headers.get('Cookie'), self.headers.get('X-Regno-Session'))
                state = session['state']
                if path == '/api/coalition-preview':
                    if set(command) != {'parties', 'terms'}:
                        raise ValueError('Campi della proposta di coalizione non validi.')
                    projected = preview_coalition(state, command['parties'], command['terms'])
                    self.json_reply(200, {'state': state, **projected}, token)
                    return
                if path == '/api/premier-change-preview':
                    if set(command) != {'action', 'candidate_id'} or command['action'] not in ('dismiss', 'replace'):
                        raise ValueError('Campi o azione del cambio premier non validi.')
                    projected = preview_premier_change(state, command['action'], command['candidate_id'])
                    self.json_reply(200, {'state': state, **projected}, token)
                    return
                if path == '/api/prime-minister-preview':
                    if set(command) != {'candidate_id'}:
                        raise ValueError('Campi dell’anteprima di nomina del premier non validi.')
                    projected = preview_prime_minister(state, command['candidate_id'])
                    self.json_reply(200, {'state': state, **projected}, token)
                    return
                if path == '/api/appointment-preview':
                    if set(command) != {'portfolio_id', 'candidate_id'}:
                        raise ValueError('Campi dell’anteprima di nomina non validi.')
                    projected = preview_appointment(state, command['portfolio_id'], command['candidate_id'])
                    self.json_reply(200, {'state': state, **projected}, token)
                    return
                if path == '/api/minister-preview':
                    if set(command) != {'decision_id'}:
                        raise ValueError('Campi dell’anteprima politica non validi.')
                    projected = preview_minister_cancellation(state, command['decision_id'])
                    self.json_reply(200, {'state': state, **projected}, token)
                    return
                if path == '/api/public-preview':
                    if set(command) != {'changes'}:
                        raise ValueError('Campi dell’anteprima operativa non validi.')
                    projected = preview_public_controls(state, command['changes'])
                    self.json_reply(200, {'state': state, **projected}, token)
                    return
                if path == '/api/quote':
                    if set(command) not in ({'province_id', 'resource_id', 'side', 'quantity'}, {'province_id', 'resource_id', 'side', 'quantity', 'actor_id'}):
                        raise ValueError('Campi del preventivo non validi.')
                    quote = quote_trade(state, command['province_id'], command['resource_id'], command['side'], command['quantity'], command.get('actor_id'))
                    self.json_reply(200, {'state': state, 'quote': quote}, token)
                    return
                if path == '/api/command':
                    action = command.get('action')
                    if action == 'pause' and set(command) == {'action', 'paused'}:
                        result = set_paused(state, command['paused'])
                    elif action == 'speed' and set(command) == {'action', 'speed'}:
                        result = set_speed(state, command['speed'])
                    elif action == 'tick' and set(command) == {'action', 'elapsed_ms'}:
                        value = command['elapsed_ms']
                        if type(value) is not int or not 0 <= value <= 2000:
                            raise ValueError('Intervallo non valido: 0–2000 ms.')
                        result = advance_elapsed(state, value)
                    elif action == 'step' and set(command) == {'action', 'days'}:
                        value = command['days']
                        if type(value) is not int or not 1 <= value <= 30 or not state['clock']['paused']:
                            raise ValueError('Avanzamento manuale: 1–30 giorni, solo in pausa.')
                        result = step_days(state, value)
                    elif action == 'dispatch' and set(command) in ({'action', 'origin', 'destination', 'resource', 'amount'}, {'action', 'origin', 'destination', 'resource', 'amount', 'route_id'}):
                        result = dispatch(state, command['origin'], command['destination'], command['resource'], command['amount'], command.get('route_id'))
                    elif action == 'directive' and set(command) == {'action', 'province_id', 'kind', 'line_id', 'enabled', 'priority'}:
                        result = set_directive(state, command['province_id'], command['kind'], command['line_id'], command['enabled'], command['priority'])
                    elif action == 'trade' and {'action', 'province_id', 'resource_id', 'side', 'quantity'} <= set(command) <= {'action', 'province_id', 'resource_id', 'side', 'quantity', 'expected_cost', 'actor_id'}:
                        if 'expected_cost' in command and type(command['expected_cost']) is not int:
                            raise ValueError('Importo del preventivo intero richiesto.')
                        result = trade(state, command['province_id'], command['resource_id'], command['side'], command['quantity'], command.get('expected_cost'), command.get('actor_id'))
                    elif action == 'public_controls' and set(command) in ({'action', 'changes'}, {'action', 'changes', 'preview_basis'}):
                        result = set_public_controls(state, command['changes'])
                        if ('preview_basis' in command and (type(command['preview_basis']) is not str
                                or command['preview_basis'] != public_control_basis(state, command['changes']))):
                            raise ValueError('Anteprima operativa superata: ricalcola prima di applicare.')
                    elif action == 'cancel_minister_decision' and set(command) == {'action', 'decision_id', 'preview_basis'}:
                        result = cancel_minister_decision(state, command['decision_id'])
                        if (type(command['preview_basis']) is not str or command['preview_basis'] != public_control_basis(state, [{'cancel_decision': command['decision_id']}])):
                            raise ValueError('Anteprima politica superata: ricalcola prima di annullare.')
                    elif action == 'appoint_minister' and set(command) == {'action', 'portfolio_id', 'candidate_id', 'preview_basis'}:
                        result = appoint_minister(state, command['portfolio_id'], command['candidate_id'])
                        change = [{'portfolio_id': command['portfolio_id'], 'candidate_id': command['candidate_id']}]
                        if (type(command['preview_basis']) is not str or command['preview_basis'] != public_control_basis(state, change)):
                            raise ValueError('Anteprima di nomina superata: ricalcola prima di confermare.')
                    elif action == 'appoint_prime_minister' and set(command) == {'action', 'candidate_id', 'preview_basis'}:
                        result = appoint_prime_minister(state, command['candidate_id'])
                        if (type(command['preview_basis']) is not str or command['preview_basis'] != public_control_basis(state, [{'prime_minister': command['candidate_id']}])):
                            raise ValueError('Anteprima del premier superata: ricalcola prima di confermare.')
                    elif action == 'change_prime_minister' and set(command) == {'action', 'change', 'candidate_id', 'preview_basis'}:
                        if command['change'] not in ('dismiss', 'replace'):
                            raise ValueError('Revoca o sostituzione richiesta.')
                        result = change_prime_minister(state, command['change'], command['candidate_id'])
                        expected = public_control_basis(state, [{'premier_action': command['change'], 'candidate_id': command['candidate_id']}])
                        if type(command['preview_basis']) is not str or command['preview_basis'] != expected:
                            raise ValueError('Anteprima del cambio premier superata: ricalcola prima di confermare.')
                    elif action == 'propose_coalition' and set(command) == {'action', 'parties', 'terms', 'preview_basis'}:
                        projected = preview_coalition(state, command['parties'], command['terms'])
                        if type(command['preview_basis']) is not str or command['preview_basis'] != projected['basis']:
                            raise ValueError('Anteprima della coalizione superata: ricalcola prima di confermare.')
                        result = propose_coalition(state, command['parties'], command['terms'])
                    elif action == 'reset' and set(command) == {'action'}:
                        result = create_state(self.server.scenario, 'ALBA', 42)
                    else:
                        raise ValueError('Comando non riconosciuto.')
                elif path == '/api/import':
                    result = decode_save(command)
                    # Bounded daily diagnostics, not an arbitrary scenario-hosting service.
                    if result['scenario'] != self.server.scenario:
                        raise ValueError('Questo pannello accetta soltanto la fixture sintetica inclusa.')
                else:
                    self.json_reply(404, {'error': 'Endpoint non trovato.'})
                    return
                session['state'] = result  # Commit only after successful validation.
                self.json_reply(200, result, token)
        except (ValueError, UnicodeError, OverflowError) as error:
            self.json_reply(400, {'error': str(error)[:1000]})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8000)
    parser.add_argument('--scenario', choices=('diagnostic-household-purchases.json', 'diagnostic-enterprise-trading.json', 'diagnostic-fiscal-treasury.json', 'diagnostic-ministerial-procurement.json', 'diagnostic-public-distribution.json', 'diagnostic-public-freight.json', 'diagnostic-ministerial-decisions.json', 'diagnostic-cabinet-appointments.json', 'diagnostic-candidate-programs.json', 'diagnostic-prime-minister.json', 'diagnostic-parliament.json', 'diagnostic-coalition.json', 'diagnostic-commitments.json'), default='diagnostic-commitments.json')
    args = parser.parse_args()
    server = DiagnosticServer(('0.0.0.0', args.port), args.scenario)
    print(f'Pannello diagnostico disponibile sulla porta {server.server_port}', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
