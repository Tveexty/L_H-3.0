"""Run after npm run build. No model, system lock or external network is used."""
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
import shutil
import sys

DIST = Path(__file__).resolve().parents[1] / 'dist'
capture = '--capture' in sys.argv
state = dict(minutes=0, idle=0, prompts=[], power=[])


def serve(route):
    req = route.request
    url = urlsplit(req.url)
    path = (DIST / (url.path.strip('/') or 'index.html')).resolve()
    if url.hostname != 'localhost':
        route.abort()
    elif path.is_relative_to(DIST) and path.is_file():
        route.fulfill(path=path)
    elif url.path == '/api/kernel/ai2/config':
        route.fulfill(json=dict(config=dict(provider='ollama', custom_model='test')))
    elif url.path == '/api/kernel/ai2/widget':
        state['prompts'].append(req.post_data_json)
        route.fulfill(json=dict(model='test', recipe=dict(title='Сводка', metrics=['cpu', 'ram'],
                                                          seconds=False, wide=True, palette='mint')))
    elif url.path == '/api/kernel/desktop-lock':
        if req.method == 'POST':
            state['minutes'] = req.post_data_json['minutes']
        route.fulfill(json=dict(available=True, requested=False, idle=state['idle'], minutes=state['minutes'], error=''))
    else:
        if url.path == '/api/kernel/power':
            state['power'].append(req.post_data_json)
        route.fulfill(status=503, json=dict(ok=False))


with sync_playwright() as pl:
    browser = pl.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport={'width': 1366, 'height': 880}, locale='ru-RU')
    page.route('**/*', serve)
    page.set_default_timeout(7500)
    page.goto('http://localhost/')
    page.locator('[data-luma-taskbar]').wait_for()
    page.keyboard.press('Alt+j')
    studio = page.get_by_role('dialog', name='Widget Studio')
    prompt = studio.locator('#widget-prompt')
    generate = studio.get_by_text('Собрать макет', exact=True)
    prompt.fill('Отсчёт до 31.02.2027')
    generate.click()
    expect(studio).to_contain_text('Проверьте дату события')
    prompt.fill('Фиолетовые часы с секундами, дата и прогресс дня «Мой день»')
    generate.click()
    expect(studio).to_contain_text('Макет собран на устройстве')
    if capture:
        studio.screenshot(path='/tmp/studio12.png')
    studio.get_by_text('На рабочий стол', exact=True).click()
    expect(studio).to_have_count(0)
    widget = page.locator('[data-studio-widget="Мой день"]')
    expect(widget).to_be_visible()
    before = widget.inner_text()
    expect(widget).not_to_have_text(before, timeout=3000)
    widget.get_by_label('Изменить виджет').click()
    studio.get_by_label('Название', exact=True).fill('Время')
    studio.get_by_text('Сохранить изменения', exact=True).click()
    expect(studio).to_have_count(0)
    expect(widget).to_have_count(0)
    page.wait_for_timeout(950)
    page.reload()
    expect(page.locator('[data-studio-widget="Время"]')).to_be_visible()
    assert not state['prompts']
    print('PASS offline design, invalid date, placement, editing and persistence')
    page.keyboard.press('Alt+j')
    prompt.fill('Покажи нагрузку')
    studio.get_by_text('Ollama', exact=True).click()
    generate.click()
    expect(studio.locator('[data-studio-widget="Сводка"]')).to_be_visible()
    assert state['prompts'] == [dict(prompt='Покажи нагрузку')]
    studio.get_by_label('Закрыть студию').click()
    print('PASS optional Ollama flow with simulated reply')
    page.keyboard.press('Alt+Shift+l')
    page.get_by_text('Предпросмотр заставки', exact=True).click()
    overlay = page.get_by_role('dialog', name='Заставка Luma')
    expect(overlay).to_contain_text('ПК не будет заблокирован')
    if capture:
        overlay.screenshot(path='/tmp/lock12.png')
    page.keyboard.press('Escape')
    expect(overlay).to_have_count(0)
    assert state['minutes'] == 0
    state['idle'] = 52
    page.get_by_label('Интервал блокировки').select_option('1')
    expect(overlay).to_contain_text('До блокировки Windows')
    state['idle'] = 0
    page.mouse.move(20, 20)
    expect(overlay).to_have_count(0)
    page.get_by_label('Интервал блокировки').select_option('0')
    page.wait_for_timeout(1200)
    assert state['minutes'] == 0 and not state['power']
    print('PASS preview, simulated idle warning, activity and disabling')
    browser.close()
