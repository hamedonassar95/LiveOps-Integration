"""Exercise the built UI in Chromium with a deterministic, offline image fixture."""
import base64
import pathlib

from playwright.sync_api import expect, sync_playwright

ORIGIN = "http://127.0.0.1:4173"
PROMPT = "Deterministic violet wallpaper"
PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR0kAAAAASUVORK5CYII="
)
IMAGE = "data:image/png;base64," + base64.b64encode(PNG).decode("ascii")


def main():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        context = browser.new_context(
            viewport={"width": 390, "height": 844}, accept_downloads=True,
            service_workers="block",
        )
        requests = []

        def route_request(route):
            request = route.request
            if request.url == ORIGIN + "/api/generate-wallpapers" and request.method == "POST":
                requests.append(request.post_data_json)
                route.fulfill(json={
                    "success": True,
                    "wallpapers": [{
                        "id": f"fixture-{index}", "imageUrl": IMAGE, "prompt": PROMPT,
                        "variationIndex": index, "createdAt": 1700000000000,
                        "aspectRatio": "9:16", "imageSize": "2K", "model": "fixture",
                    } for index in range(1, 5)],
                })
            elif request.url.startswith(ORIGIN + "/"):
                route.continue_()
            else:
                route.abort()

        context.route("**/*", route_request)
        page = context.new_page()
        page.goto(ORIGIN, wait_until="domcontentloaded")
        generate = page.get_by_role("button", name="Generate 4 Variations (9:16)")
        expect(generate).to_be_disabled()
        page.get_by_placeholder("e.g. rainy cyberpunk", exact=False).fill(PROMPT)
        generate.click()
        images = page.get_by_role("img", name=PROMPT, exact=True)
        expect(images).to_have_count(4)
        expect(images.first).to_be_visible()
        assert requests and len(requests) == 1, requests
        assert requests[0]["prompt"] == PROMPT and requests[0]["count"] == 4
        with page.expect_download() as event:
            page.get_by_title("Download wallpaper", exact=True).first.click()
        download = event.value
        assert download.suggested_filename.endswith("-var1.png")
        assert pathlib.Path(download.path()).read_bytes() == PNG
        browser.close()
        print("PASS: mobile-width generation fixture, four preview cards, exact PNG download")


if __name__ == "__main__":
    main()
