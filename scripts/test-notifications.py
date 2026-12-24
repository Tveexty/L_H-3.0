"""UI regression test with synthetic notifications. Run after npm run build."""
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
import re
import shutil
import time

DIST = Path(__file__).resolve().parents[1] / 'dist'
now = int(time.time()*1000) - 60000
items = [
    dict(ID='one', App='Telegram', Sender='Марина', Text='Встречаемся в 18:30 у выставки?', CanReply=True, Time=now),
    dict(ID='two', App='Signal', Sender='Команда', Text='Макет готов. Посмотрите, когда будет время.', CanReply=False, Time=now-240000),
    dict(ID='three', App='WhatsApp', Sender='Илья', Text='Фотографии уже в общей папке.', CanReply=True, Time=now-540000),
]
state = dict(locked=False, receipt={}, outcome='rejected', posts=[])


def serve(route):
    req = route.request
    url = urlsplit(req.url)
    path = (DIST / (url.path.strip('/') or 'index.html')).resolve()
    if url.hostname != 'localhost':
        route.abort()
    elif path.is_relative_to(DIST) and path.is_file():
        route.fulfill(path=path)
    elif url.path == '/api/kernel/mobile':
        if req.method == 'POST':
            state['posts'].append(req.post_data_json)
            state['receipt'] = dict(ID=str(len(state['posts'])), State='pending')
        elif state['receipt']:
            state['receipt']['State'] = state['outcome']
        phone = dict(Device='Android', Battery=85, Messages=[] if state['locked'] else items,
                     NotificationMode='locked' if state['locked'] else 'reply')
        route.fulfill(json=dict(online=True, paired=True, phone=phone, receipt=state['receipt']))
    elif url.path == '/api/kernel/notifications/os':
        assert req.method == 'GET'
        route.fulfill(json=dict(ok=True, diagnostics={'winrt_access_status': 'denied'},
            notifications=[dict(id='w', app_key='discord', app='Discord', title='Канал',
                                body='Тест Windows', timestamp=now-30000)]))
    else:
        route.fulfill(status=503, json={'ok': False})


with sync_playwright() as pl:
    browser = pl.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport={'width': 1180, 'height': 862})
    page.route('**/*', serve)
    page.set_default_timeout(8500)
    page.goto('http://localhost/')
    page.locator('[data-luma-taskbar]').wait_for()
    page.keyboard.press('Alt+n')
    page.get_by_text('Тест Windows', exact=True).first.wait_for()
    page.get_by_text('Подсказка', exact=True).click()
    page.get_by_text('Доступ WinRT запрещён.', exact=False).first.wait_for()
    page.get_by_text('Подсказка', exact=True).click()
    page.get_by_role('button', name=re.compile('^Android')).first.click()
    search = page.get_by_placeholder('Приложение, отправитель или текст…')
    expect(page.get_by_text('Тест Windows', exact=True)).to_have_count(0)
    expect(page.get_by_label('Отправить ответ')).to_have_count(2)
    search.fill('signal')
    expect(page.get_by_text('Только чтение', exact=False).first).to_be_visible()
    expect(page.get_by_label('Отправить ответ')).to_have_count(0)
    search.fill('марина')
    field = page.get_by_label('Ответ для Марина')
    field.fill('Буду!')
    field.press('Enter')
    page.get_by_text('Android отклонил ответ', exact=False).first.wait_for()
    expect(field).to_have_value('Буду!')
    state['outcome'] = 'accepted'
    field.press('Enter')
    page.get_by_text('Передано приложению на телефоне', exact=True).wait_for()
    expect(field).to_have_value('')
    assert len(state['posts']) == 2
    assert all(p == dict(Kind='reply', Target='one', Text='Буду!') for p in state['posts'])
    search.fill('')
    state['locked'] = True
    expect(field).to_have_count(0)
    state['locked'] = False
    field.wait_for()
    page.get_by_label('Скрыть в Luma').first.click()
    page.wait_for_timeout(1750)
    expect(field).to_have_count(0)
    page.get_by_text('Скрыть все', exact=True).click()
    page.wait_for_timeout(1800)
    expect(page.get_by_label('Скрыть в Luma')).to_have_count(0)
    browser.close()
    print('PASS Windows and Android filters, read-only card, rejected and accepted replies, lock, local dismissal.')
