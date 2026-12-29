"""回路プロジェクトの JSON 往復をローカルの index.html で確認する。

Python Playwright と Chromium を導入した環境で実行する。
    python tests/project_browser.py
Chromium のパスは CHROMIUM_PATH、画像の保存先は SCREENSHOTS で指定できる。
"""
import json
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


HOME = (Path(__file__).resolve().parents[1] / "index.html").as_uri()


def exercise(browser, width):
    mobile = width < 500
    context = browser.new_context(
        viewport={"width": width, "height": 844 if mobile else 950},
        is_mobile=mobile,
        has_touch=mobile,
        offline=True,
        accept_downloads=True,
    )
    page = context.new_page()
    page.set_default_timeout(6000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("requestfailed", lambda request: errors.append(request.url))

    def press(selector):
        button = page.locator(selector).first
        if mobile:
            button.tap()
        else:
            button.click()

    def action(name):
        press(f'[data-act="{name}"]')

    def capture(name):
        if os.environ.get("SCREENSHOTS"):
            path = Path(os.environ["SCREENSHOTS"]) / f"project-{name}-{width}.png"
            page.screenshot(path=str(path), full_page=True)

    def no_overflow():
        assert page.evaluate(
            "() => document.documentElement.scrollWidth <= window.innerWidth"
        ), f"回路の表示が画面幅 {width} を超えています"

    name_field = page.locator("[data-project-name]")
    result = page.locator("[data-project-result]")
    confirm = page.locator('[data-act="import"]')
    picker = page.locator("[data-project-file]")

    def export_project(task, name):
        # ダウンロード結果そのものを再読込する。アプリの内部状態は読まない。
        with page.expect_download() as download:
            action("export")
        file = download.value
        assert file.suggested_filename.lower().endswith(".json")
        raw = file.path().read_bytes()
        data = json.loads(raw)
        assert data["format"] == "logic-lab-circuit"
        assert data["version"] == 1
        assert data["task"] == task, data["task"]
        assert data["name"] == name, data["name"]
        assert isinstance(data["nodes"], list) and data["nodes"]
        assert len(data["nodes"]) == page.locator(".ce-canvas [data-node]").count()
        return data, raw

    def upload(raw):
        picker.set_input_files({
            "name": "project.json",
            "mimeType": "application/json",
            "buffer": raw,
        })

    def load_project(raw):
        upload(raw)
        expect(confirm).to_be_visible()
        action("import")
        expect(confirm).to_be_hidden()

    def check_sum(value):
        # 出力部品の表示を Co, S3, S2, S1, S0 の順で読み取る。
        for label, bit in zip(("Co", "S3", "S2", "S1", "S0"), f"{value:05b}"):
            pin = f'.ce-canvas [data-node][aria-label^="{label} = {bit}"]'
            expect(page.locator(pin)).to_be_visible()

    try:
        page.goto(HOME + "#circuit/free")
        press('[data-example="clock"]')
        expect(page).to_have_url(HOME + "#circuit/clock")
        expect(result).to_contain_text("23:59:55")
        for second in range(56, 60):
            action("cycle")
            expect(result).to_contain_text(f"23:59:{second}")
        clock_name = f"日付変更テスト{width}"
        name_field.fill(clock_name)
        clock, clock_file = export_project("clock", clock_name)
        no_overflow()
        capture("clock")
        # 自動保存された時計とダウンロード済みファイルの状態を意図的に変える。
        action("cycle")
        expect(result).to_contain_text("00:00:00")

        press('[data-example="adder"]')
        expect(page).to_have_url(HOME + "#circuit/adder")
        check_sum(7 + 5)
        press('[data-toggle]:has-text("A3")')
        check_sum(15 + 5)
        adder_name = f"桁上がり{width}"
        name_field.fill(adder_name)
        adder, adder_file = export_project("adder", adder_name)
        adder_size = len(adder["nodes"])
        assert adder_size > len(clock["nodes"])
        no_overflow()
        capture("adder")
        press('[data-toggle]:has-text("A3")')
        check_sum(7 + 5)

        # 読込候補の表示だけでは編集中の加算器を置換しない。
        upload(clock_file)
        expect(confirm).to_be_visible()
        expect(page.locator(".ce-canvas [data-node]")).to_have_count(adder_size)
        action("import")
        expect(confirm).to_be_hidden()
        expect(name_field).to_have_value(clock_name)
        expect(page).to_have_url(HOME + "#circuit/clock")
        expect(result).to_contain_text("23:59:59")
        restored, _ = export_project("clock", clock_name)
        assert restored["nodes"] == clock["nodes"], "時計の部品・配線・状態が変わりました"
        action("cycle")
        expect(result).to_contain_text("00:00:00")
        midnight, _ = export_project("clock", clock_name)

        # 構文エラーと、JSON として正しい別形式のデータを区別して検査する。
        upload(b'{"format": "logic-lab-circuit", "version": 1, "nodes": [')
        warning = page.locator("[data-project-status].ce-warn")
        expect(warning).to_be_visible()
        expect(confirm).to_be_hidden()
        # 有効な候補の後に不正なデータを選んだ場合も、古い候補を反映できないこと。
        upload(clock_file)
        expect(confirm).to_be_visible()
        upload(json.dumps(dict(clock, format="unrecognized")).encode())
        expect(warning).to_be_visible()
        expect(confirm).to_be_hidden()
        expect(name_field).to_have_value(clock_name)
        expect(result).to_contain_text("00:00:00")
        unchanged, _ = export_project("clock", clock_name)
        assert unchanged["nodes"] == midnight["nodes"], "破損ファイルが時計を変更しました"

        load_project(adder_file)
        expect(page).to_have_url(HOME + "#circuit/adder")
        expect(name_field).to_have_value(adder_name)
        check_sum(15 + 5)
        restored, _ = export_project("adder", adder_name)
        assert restored["nodes"] == adder["nodes"], "加算器の状態が変わりました"

        # 既存の組立課題を端子タップで完成させ、別の回路状態から復元する。
        page.goto(HOME + "#circuit/and")
        for pin in ("1,-1", "2,1", "2,-1", "3,0"):
            press(f'[data-pin="{pin}"] .ce-hit')
        action("check")
        expect(page.locator(".ce-feedback .ce-good")).to_contain_text("合格")
        and_name = f"直列の条件{width}"
        name_field.fill(and_name)
        original, and_file = export_project("and", and_name)
        action("reset")
        action("check")
        expect(page.locator(".ce-feedback .ce-bad")).to_be_visible()
        load_project(and_file)
        expect(name_field).to_have_value(and_name)
        action("check")
        expect(page.locator(".ce-feedback .ce-good")).to_contain_text("合格")
        restored, _ = export_project("and", and_name)
        assert restored["nodes"] == original["nodes"], "課題の配線が復元されていません"
        no_overflow()
        assert not errors, errors
        print(
            f"PASS {width}px {'touch' if mobile else 'desktop'} | "
            f"時計 23:59:55 → 23:59:59 → JSON 復元 → 00:00:00 | "
            f"加算器 {adder_size} 部品 12 → 20 → JSON 復元 | 破損・異形式ファイル拒否 | AND 復元・再採点"
        )
    finally:
        context.close()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        chromium = playwright.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH") or None
        )
        try:
            for size in (1366, 390):
                exercise(chromium, size)
        finally:
            chromium.close()
