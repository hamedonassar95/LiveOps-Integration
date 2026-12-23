"""Exercise the built UI in Chromium with a deterministic, offline image fixture."""
import base64
import pathlib
import struct
import zlib

from playwright.sync_api import expect, sync_playwright

ORIGIN = "http://127.0.0.1:4173"
PROMPT = "Deterministic violet wallpaper"
def png_chunk(name, data):
    return struct.pack(">I", len(data)) + name + data + struct.pack(">I", zlib.crc32(name + data))


PNG = (
    b"\x89PNG\r\n\x1a\n"
    + png_chunk(b"IHDR", struct.pack(">IIBBBBB", 90, 160, 8, 2, 0, 0, 0))
    + png_chunk(b"IDAT", zlib.compress((b"\x00" + b"\x60\x20\xa0" * 90) * 160))
    + png_chunk(b"IEND", b"")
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
        prompt_field = page.get_by_placeholder("e.g. rainy cyberpunk", exact=False)
        prompt_field.fill("")
        expect(generate).to_be_disabled()
        prompt_field.fill(PROMPT)
        generate.click()
        images = page.get_by_role("img", name=PROMPT, exact=True)
        expect(images).to_have_count(4)
        expect(images.first).to_be_visible()
        page.wait_for_function("""() => [...document.images].filter(
            image => image.alt === 'Deterministic violet wallpaper' && image.naturalWidth === 90
        ).length >= 1""")
        images.first.hover()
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
