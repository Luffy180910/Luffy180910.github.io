from __future__ import annotations

from tests.conftest import load_script_module


def test_extract_title_prefers_heading_over_title():
    module = load_script_module("generate_content_index")
    html = "<title>Fallback</title><h1>  Hello <em>World</em> </h1>"

    assert module.extract_title(html, "post") == "Hello World"


def test_collect_blog_items_skips_index_and_uses_extracted_title(tmp_path, monkeypatch):
    module = load_script_module("generate_content_index")
    blog_dir = tmp_path / "pages" / "blog"
    blog_dir.mkdir(parents=True)
    (blog_dir / "index.html").write_text("<title>Index</title>", encoding="utf-8")
    (blog_dir / "hello-world.html").write_text(
        "<html><head><title>Ignored</title></head><body><h2>Hello Blog</h2></body></html>",
        encoding="utf-8",
    )

    monkeypatch.setattr(module, "BLOG_DIR", blog_dir)

    assert module.collect_blog_items() == [
        {"title": "Hello Blog", "href": "/pages/blog/hello-world.html"}
    ]


def test_collect_video_items_humanizes_mp4_filenames(tmp_path, monkeypatch):
    module = load_script_module("generate_content_index")
    monkeypatch.setattr(module, "ROOT", tmp_path)
    video_dir = tmp_path / "assets" / "video"
    video_dir.mkdir(parents=True)
    (video_dir / "my_demo-video.mp4").write_bytes(b"")
    (video_dir / "ignored.webm").write_bytes(b"")

    monkeypatch.setattr(module, "VIDEO_ASSETS_DIR", video_dir)

    assert module.collect_video_items() == [
        {"title": "my demo video", "src": "/assets/video/my_demo-video.mp4"}
    ]


def test_collect_blog_items_skips_unlisted_pages(tmp_path, monkeypatch):
    module = load_script_module("generate_content_index")
    blog_dir = tmp_path / "pages" / "blog"
    blog_dir.mkdir(parents=True)
    (blog_dir / "public.html").write_text("<h1>Public</h1>", encoding="utf-8")
    (blog_dir / "daily.html").write_text("<h1>Private Diary</h1>", encoding="utf-8")

    monkeypatch.setattr(module, "BLOG_DIR", blog_dir)
    monkeypatch.setattr(module, "BLOG_UNLISTED", {"daily.html"})

    assert module.collect_blog_items() == [
        {"title": "Public", "href": "/pages/blog/public.html"}
    ]


def test_blog_title_overrides_beat_extracted_heading(tmp_path, monkeypatch):
    module = load_script_module("generate_content_index")
    blog_dir = tmp_path / "pages" / "blog"
    blog_dir.mkdir(parents=True)
    (blog_dir / "radix.html").write_text("<h1>radix</h1>", encoding="utf-8")

    monkeypatch.setattr(module, "BLOG_DIR", blog_dir)
    monkeypatch.setattr(module, "BLOG_TITLE_OVERRIDES", {"radix.html": "Radix"})

    assert module.collect_blog_items() == [
        {"title": "Radix", "href": "/pages/blog/radix.html"}
    ]


def test_rendered_blog_index_matches_committed_page():
    """Regression guard for the bug where the templates clobbered the design.

    The generator must reproduce the hand-polished list page exactly, otherwise
    running it would silently drop the cyber-hero block and zh-CN lang.
    """
    module = load_script_module("generate_content_index")
    committed = (module.BLOG_DIR / "index.html").read_text(encoding="utf-8")

    assert module.render_blog_index(module.collect_blog_items()) == committed


def test_json_indexes_agree_with_rendered_list_page():
    """The JSON index and the rendered blog listing must show the same titles."""
    module = load_script_module("generate_content_index")

    blog_items = module.collect_blog_items()
    blog_html = module.render_blog_index(blog_items)
    for item in blog_items:
        assert f'<h2>{item["title"]}</h2>' in blog_html


def test_video_page_is_not_generated():
    """The video page is hand-maintained, so the generator has no template for it.

    Regression guard: rendering it from a template used to overwrite the
    poster-grid gallery built in pages/video/gallery.js.
    """
    module = load_script_module("generate_content_index")

    assert not hasattr(module, "render_video_index")
    # Its data index is still produced.
    assert isinstance(module.collect_video_items(), list)


def test_main_does_not_rewrite_video_page(tmp_path, monkeypatch):
    """Running the generator must leave the hand-maintained video page alone."""
    module = load_script_module("generate_content_index")

    blog_dir = tmp_path / "pages" / "blog"
    blog_dir.mkdir(parents=True)
    (blog_dir / "sample.html").write_text("<h1>Sample</h1>", encoding="utf-8")

    video_dir = tmp_path / "assets" / "video"
    video_dir.mkdir(parents=True)
    (video_dir / "clip.mp4").write_bytes(b"")

    video_page = tmp_path / "pages" / "video" / "index.html"
    video_page.parent.mkdir(parents=True)
    video_page.write_text("<!-- hand-maintained -->\n", encoding="utf-8")

    monkeypatch.setattr(module, "ROOT", tmp_path)
    monkeypatch.setattr(module, "BLOG_DIR", blog_dir)
    monkeypatch.setattr(module, "CONTENT_DIR", tmp_path / "content" / "index")
    monkeypatch.setattr(module, "VIDEO_ASSETS_DIR", video_dir)

    module.main()

    assert video_page.read_text(encoding="utf-8") == "<!-- hand-maintained -->\n"


def test_ensure_generated_css_does_not_overwrite_existing(tmp_path, monkeypatch):
    module = load_script_module("generate_content_index")
    monkeypatch.setattr(module, "ROOT", tmp_path)

    css_path = tmp_path / "assets" / "site" / "generated-list-pages.css"
    css_path.parent.mkdir(parents=True)
    css_path.write_text("/* hand-authored */\n", encoding="utf-8")

    module.ensure_generated_css()

    assert css_path.read_text(encoding="utf-8") == "/* hand-authored */\n"


def test_ensure_generated_css_creates_fallback_when_missing(tmp_path, monkeypatch):
    module = load_script_module("generate_content_index")
    monkeypatch.setattr(module, "ROOT", tmp_path)

    module.ensure_generated_css()

    css_path = tmp_path / "assets" / "site" / "generated-list-pages.css"
    assert css_path.exists()
    assert ".list-page" in css_path.read_text(encoding="utf-8")
