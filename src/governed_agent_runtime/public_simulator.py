"""Finite, preset-only synthetic PoC. No provider or host-management switches."""

import argparse
import asyncio
import re
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

from starlette.responses import HTMLResponse, JSONResponse, RedirectResponse

from governed_agent_runtime.live_dialogue import DialogueService, DialogueSimulator
from governed_agent_runtime.live_http import create_app
from governed_agent_runtime.live_service import LiveError


def https_origin(value):
    parsed = urlsplit(value)
    return (parsed.scheme == 'https' and bool(parsed.hostname) and
            not parsed.username and not parsed.password and
            not parsed.path and not parsed.query and not parsed.fragment and
            value == f'https://{parsed.netloc}')


class PublicSimulator(DialogueService):
    cookie_name = 'gar_public_simulator'

    def __init__(self, root, evidence, *, site_origin=None):
        self.site_origin = site_origin
        self.entry_ids = set()
        self.admission_deadline = time.monotonic() + 3600
        super().__init__(root, evidence, provider=DialogueSimulator(), input_profile='preset-only',
                         max_preparations=20, preparation_seconds=30, inference_seconds=30,
                         ready_seconds=120, confirmation_seconds=120)

    async def enter(self, request):
        """One document hint per click. No session access or API credentials."""
        headers = request.headers
        no_store = {'Cache-Control': 'no-store'}
        fallback = RedirectResponse('/#live', status_code=303, headers=no_store)
        if (not self.site_origin or len(headers.getlist('host')) != 1
                or headers.getlist('origin') != [self.site_origin]
                or headers.getlist('sec-fetch-mode') != ['navigate']
                or headers.getlist('sec-fetch-dest') != ['document']):
            return JSONResponse({'code': 'ORIGIN_REJECTED'}, 403, headers=no_store)
        if headers.getlist('sec-fetch-user') != ['?1']:
            return fallback
        if (request.url.query or headers.getlist('content-type') !=
                ['application/x-www-form-urlencoded']):
            return JSONResponse({'code': 'INVALID_REQUEST'}, 400, headers=no_store)
        raw = bytearray()
        try:
            async with asyncio.timeout(5):
                async for chunk in request.stream():
                    if len(raw) + len(chunk) > 43:
                        return JSONResponse({'code': 'REQUEST_TOO_LARGE'}, 413, headers=no_store)
                    raw.extend(chunk)
        except TimeoutError:
            return JSONResponse({'code': 'REQUEST_TIMEOUT'}, 408, headers=no_store)
        if not re.fullmatch(rb'intent=[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-'
                            rb'[89ab][a-f0-9]{3}-[a-f0-9]{12}', raw):
            return JSONResponse({'code': 'INVALID_REQUEST'}, 400, headers=no_store)
        # Single worker. No await between lookup and insertion, no ID eviction.
        click = bytes(raw[7:])
        if click in self.entry_ids or len(self.entry_ids) >= 512:
            return fallback
        self.entry_ids.add(click)
        html = (self.root / 'ui/dist/index.html').read_text(encoding='utf-8')
        return HTMLResponse(html.replace('<head>', '<head><meta name="gar-entry" content="once">',
                                         1), headers=no_store)

    def status(self):
        result = super().status()
        if self.monotonic() >= self.admission_deadline:
            result.update(availability='unavailable', unavailability_reason='PUBLIC_PAUSED')
        return result

    def command(self, session, path, body):
        if (body.get('command') == 'prepare' and body.get('command_id') not in session['commands']
                and self.monotonic() >= self.admission_deadline):
            raise LiveError('PUBLIC_PAUSED', 503)
        return super().command(session, path, body)


class Bucket:
    def __init__(self, capacity, per_second):
        self.capacity, self.per_second = capacity, per_second
        self.tokens, self.updated = float(capacity), time.monotonic()

    def take(self):
        current = time.monotonic()
        self.tokens = min(self.capacity, self.tokens + (current-self.updated)*self.per_second)
        self.updated = current
        if self.tokens < 1:
            return False
        self.tokens -= 1
        return True


class PublicBoundary:
    """Global constant-memory bounds; forwarded client identity is never trusted."""
    def __init__(self, app, service, origin, site_origin):
        self.app, self.service = app, service
        self.host, self.site_origin = urlsplit(origin).netloc, site_origin
        self.requests = Bucket(120, 30)
        self.bootstraps = Bucket(10, 1/6)
        self.active = 0

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http':
            return await self.app(scope, receive, send)
        headers = dict(scope['headers'])
        status, body = 403, {'code': 'ORIGIN_REJECTED'}
        response_headers = {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
                            'Referrer-Policy': 'no-referrer'}
        if headers.get(b'host', b'').decode() != self.host:
            pass
        elif self.active >= 8 or not self.requests.take():
            status, body = 429, {'code': 'RATE_LIMITED'}
            response_headers['Retry-After'] = '15'
        elif scope['path'] == '/public/status':
            sent = headers.get(b'origin', b'').decode()
            if scope['method'] != 'GET':
                status, body = 405, {'code': 'METHOD_NOT_ALLOWED'}
            elif sent and sent != self.site_origin:
                pass
            else:
                status, body = 200, {'availability': self.service.status()['availability'],
                                    'provider': 'simulator'}
                if sent:
                    response_headers.update({'Access-Control-Allow-Origin': self.site_origin,
                                             'Vary': 'Origin'})
        elif scope['path'] == '/api/session/bootstrap' and not self.bootstraps.take():
            status, body = 429, {'code': 'RATE_LIMITED'}
            response_headers['Retry-After'] = '15'
        elif scope['path'] == '/app-config.json':
            status, body = 200, {'mode': 'live-enabled'}
        else:
            self.active += 1
            try:
                return await self.app(scope, receive, send)
            finally:
                self.active -= 1
        await JSONResponse(body, status_code=status, headers=response_headers)(scope, receive, send)


def create_public_simulator(root, evidence, origin, site_origin):
    if not https_origin(origin) or not https_origin(site_origin):
        raise ValueError('Exact HTTPS origins are required')
    service = PublicSimulator(root, evidence, site_origin=site_origin)
    try:
        return PublicBoundary(create_app(service, origin, _public_profile=True), service,
                              origin, site_origin)
    except Exception:
        service.close()
        raise


def main():
    import uvicorn

    parser = argparse.ArgumentParser(description='Bounded public simulator; no LLM or real tools')
    parser.add_argument('--origin', required=True)
    parser.add_argument('--site-origin', required=True)
    parser.add_argument('--port', type=int, default=8002)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[2]
    if not (root / 'ui/dist/index.html').is_file():
        parser.error('Build the UI first')
    with TemporaryDirectory(prefix='gar-public-simulator-') as evidence:
        app = create_public_simulator(root, evidence, args.origin, args.site_origin)
        uvicorn.run(app, host='127.0.0.1', port=args.port, workers=1, proxy_headers=False,
                    access_log=False, limit_concurrency=16, timeout_keep_alive=5)


if __name__ == '__main__':
    # Keep the service class identical to the HTTP adapter's canonical import.
    # A class defined by python -m in __main__ is a distinct Python type.
    # Ruff 0.16.0 flags the PLW0406 exemption as unused, while 0.17.8 requires it.
    from governed_agent_runtime.public_simulator import main as module_main  # noqa: PLW0406, RUF100

    module_main()
