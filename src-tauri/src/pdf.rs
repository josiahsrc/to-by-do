use std::borrow::Cow;
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::Path;
use std::rc::Rc;

use krilla::Document;
use krilla::color::luma;
use krilla::geom::{Path as Shape, PathBuilder, Point, Rect, Size, Transform};
use krilla::image::Image;
use krilla::metadata::Metadata;
use krilla::page::PageSettings;
use krilla::paint::{Fill, LineCap, LineJoin, Stroke};
use krilla::surface::Surface;
use krilla::text::{Font, GlyphId, KrillaGlyph, Tag};
use parley::style::{
    FontFamily, FontFamilyName, FontStyle, FontWeight, GenericFamily, LineHeight, StyleProperty,
};
use parley::{FontContext, LayoutContext};
use serde::Deserialize;

const PAGE: (f32, f32) = (612.0, 792.0);
const MARGIN: f32 = 54.0;
const WIDTH: f32 = PAGE.0 - 2.0 * MARGIN;
const BOTTOM: f32 = PAGE.1 - MARGIN;
const TITLE: f32 = 20.0;
const TEXT: f32 = 11.0;
const LEADING: f32 = 1.45;
const INDENT: f32 = 16.0;
const POINTS_PER_PIXEL: f32 = 0.75;
const INK: u8 = 30;
const FADED: u8 = 130;
const LINE: f32 = 0.9;
const EDGE: u8 = 205;
const FAMILIES: [&str; 4] = ["Helvetica Neue", "Segoe UI", "Noto Sans", "DejaVu Sans"];

#[derive(Deserialize)]
pub struct Note {
    pub title: String,
    pub lines: Vec<Line>,
}

#[derive(Deserialize)]
pub struct Line {
    kind: Kind,
    #[serde(default)]
    depth: u8,
    #[serde(default)]
    done: bool,
    #[serde(default)]
    runs: Vec<Run>,
    src: Option<String>,
}

#[derive(Deserialize, PartialEq, Clone, Copy)]
#[serde(rename_all = "lowercase")]
enum Kind {
    Text,
    Bullet,
    Todo,
    Image,
}

#[derive(Deserialize)]
struct Run {
    bits: u8,
    text: String,
}

enum Mark {
    Glyphs {
        at: Point,
        glyphs: Vec<KrillaGlyph>,
        font: Font,
        size: f32,
        text: Rc<str>,
        shade: u8,
    },
    Filled(Shape, u8),
    Drawn(Shape, u8, f32),
    Picture(Image, Rect),
}

struct Writer {
    fonts: FontContext,
    layouts: LayoutContext<()>,
    known: HashMap<(u64, u32, String), Font>,
    pages: Vec<Vec<Mark>>,
    y: f32,
}

impl Writer {
    fn new() -> Self {
        Self {
            fonts: FontContext::new(),
            layouts: LayoutContext::new(),
            known: HashMap::new(),
            pages: vec![Vec::new()],
            y: MARGIN,
        }
    }

    fn put(&mut self, mark: Mark) {
        if let Some(page) = self.pages.last_mut() {
            page.push(mark);
        }
    }

    fn room(&mut self, height: f32) {
        if self.y + height > BOTTOM && self.y > MARGIN {
            self.pages.push(Vec::new());
            self.y = MARGIN;
        }
    }

    fn text(&mut self, runs: &[Run], size: f32, left: f32, done: bool) -> Result<(), String> {
        let shade = if done { FADED } else { INK };
        let text: Rc<str> = runs
            .iter()
            .map(|run| run.text.as_str())
            .collect::<String>()
            .into();
        let families: Vec<_> = FAMILIES
            .map(|name| FontFamilyName::Named(Cow::Borrowed(name)))
            .into_iter()
            .chain([GenericFamily::SansSerif, GenericFamily::Emoji].map(FontFamilyName::Generic))
            .collect();
        let mut builder = self
            .layouts
            .ranged_builder(&mut self.fonts, &text, 1.0, false);
        builder.push_default(StyleProperty::FontFamily(FontFamily::List(families.into())));
        builder.push_default(StyleProperty::LineHeight(LineHeight::FontSizeRelative(
            LEADING,
        )));
        builder.push_default(StyleProperty::FontSize(size));
        let mut from = 0;
        for run in runs {
            let range = from..from + run.text.len();
            from = range.end;
            if run.bits & 1 != 0 {
                builder.push(
                    StyleProperty::FontWeight(FontWeight::new(700.0)),
                    range.clone(),
                );
            }
            if run.bits & 2 != 0 {
                builder.push(StyleProperty::FontStyle(FontStyle::Italic), range);
            }
        }
        let mut layout = builder.build(&text);
        layout.break_all_lines(Some(MARGIN + WIDTH - left));

        let step = size * LEADING;
        for line in layout.lines() {
            self.room(step);
            let metrics = line.metrics();
            let baseline = self.y + metrics.baseline - metrics.block_min_coord;
            let mut x = left + metrics.offset;
            for run in line.runs() {
                let font = self.font(&run)?;
                let start = x;
                let mut glyphs: Vec<KrillaGlyph> = Vec::new();
                for cluster in run.visual_clusters() {
                    if cluster.is_ligature_continuation() {
                        if let Some(glyph) = glyphs.last_mut() {
                            glyph.text_range.end = cluster.text_range().end;
                        }
                        continue;
                    }
                    for glyph in cluster.glyphs() {
                        glyphs.push(KrillaGlyph::new(
                            GlyphId::new(glyph.id),
                            glyph.advance / run.font_size(),
                            glyph.x / run.font_size(),
                            glyph.y / run.font_size(),
                            0.0,
                            cluster.text_range(),
                            None,
                        ));
                        x += glyph.advance;
                    }
                }
                if !glyphs.is_empty() {
                    self.put(Mark::Glyphs {
                        at: Point::from_xy(start, baseline),
                        glyphs,
                        font,
                        size: run.font_size(),
                        text: text.clone(),
                        shade,
                    });
                }
            }
            if done && x > left + metrics.offset {
                let height = baseline - size * 0.27;
                let mut strike = PathBuilder::new();
                strike.move_to(left + metrics.offset, height);
                strike.line_to(x, height);
                self.put(Mark::Drawn(shape(strike), FADED, 0.7));
            }
            self.y += step;
        }
        Ok(())
    }

    fn font(&mut self, run: &parley::layout::Run<'_, ()>) -> Result<Font, String> {
        let source = run.font().clone();
        let axes: Vec<_> = run
            .synthesis()
            .variation_settings()
            .map(|(tag, value)| (Tag::new(&tag.to_bytes()), value))
            .collect();
        let (data, id) = source.data.into_raw_parts();
        let key = (id, source.index, format!("{axes:?}"));
        if let Some(font) = self.known.get(&key) {
            return Ok(font.clone());
        }
        let font = Font::new_variable(data.into(), source.index, &axes)
            .ok_or("a font on this computer could not be read")?;
        self.known.insert(key, font.clone());
        Ok(font)
    }

    fn line(&mut self, line: &Line) -> Result<(), String> {
        let step = TEXT * LEADING;
        if line.kind == Kind::Text {
            return self.text(&line.runs, TEXT, MARGIN, false);
        }
        self.room(step);
        let left = MARGIN + INDENT * f32::from(line.depth);
        let middle = self.y + step / 2.0;
        if line.kind == Kind::Bullet {
            let dot = rounded(left + 3.0, middle - 1.75, 3.5, 1.75);
            self.put(if line.depth % 3 == 1 {
                Mark::Drawn(dot, INK, LINE)
            } else {
                Mark::Filled(dot, INK)
            });
        } else {
            let (x, y) = (left + 0.5, middle - 4.5);
            let frame = rounded(x, y, 9.0, 2.5);
            if line.done {
                self.put(Mark::Filled(frame, FADED));
                let mut tick = PathBuilder::new();
                tick.move_to(x + 2.4, y + 4.7);
                tick.line_to(x + 3.9, y + 6.3);
                tick.line_to(x + 6.7, y + 2.9);
                self.put(Mark::Drawn(shape(tick), 255, LINE));
            } else {
                self.put(Mark::Drawn(frame, INK, LINE));
            }
        }
        self.text(&line.runs, TEXT, left + INDENT, line.done)
    }

    fn picture(&mut self, image: Image) {
        let (width, height) = image.size();
        let (width, height) = (
            width as f32 * POINTS_PER_PIXEL,
            height as f32 * POINTS_PER_PIXEL,
        );
        let gap = 6.0;
        let scale = (WIDTH / width)
            .min((BOTTOM - MARGIN - 2.0 * gap) / height)
            .min(1.0);
        self.room(height * scale + 2.0 * gap);
        if let Some(place) = Rect::from_xywh(MARGIN, self.y + gap, width * scale, height * scale) {
            self.put(Mark::Picture(image, place));
            let mut edge = PathBuilder::new();
            edge.push_rect(place);
            self.put(Mark::Drawn(shape(edge), EDGE, 0.5));
        }
        self.y += height * scale + 2.0 * gap;
    }
}

fn shape(path: PathBuilder) -> Shape {
    path.finish().expect("every shape has a line in it")
}

fn rounded(x: f32, y: f32, side: f32, radius: f32) -> Shape {
    let (right, bottom) = (x + side, y + side);
    let pull = radius * 0.4477;
    let mut path = PathBuilder::new();
    path.move_to(x + radius, y);
    path.line_to(right - radius, y);
    path.cubic_to(right - pull, y, right, y + pull, right, y + radius);
    path.line_to(right, bottom - radius);
    path.cubic_to(
        right,
        bottom - pull,
        right - pull,
        bottom,
        right - radius,
        bottom,
    );
    path.line_to(x + radius, bottom);
    path.cubic_to(x + pull, bottom, x, bottom - pull, x, bottom - radius);
    path.line_to(x, y + radius);
    path.cubic_to(x, y + pull, x + pull, y, x + radius, y);
    path.close();
    shape(path)
}

fn fill(shade: u8) -> Fill {
    Fill {
        paint: luma::Color::new(shade).into(),
        ..Fill::default()
    }
}

fn paint(surface: &mut Surface, mark: Mark) {
    match mark {
        Mark::Glyphs {
            at,
            glyphs,
            font,
            size,
            text,
            shade,
        } => {
            surface.set_stroke(None);
            surface.set_fill(Some(fill(shade)));
            surface.draw_glyphs(at, &glyphs, font, &text, size, false);
        }
        Mark::Filled(shape, shade) => {
            surface.set_stroke(None);
            surface.set_fill(Some(fill(shade)));
            surface.draw_path(&shape);
        }
        Mark::Drawn(shape, shade, width) => {
            surface.set_fill(None);
            surface.set_stroke(Some(Stroke {
                paint: luma::Color::new(shade).into(),
                width,
                line_cap: LineCap::Round,
                line_join: LineJoin::Round,
                ..Stroke::default()
            }));
            surface.draw_path(&shape);
        }
        Mark::Picture(image, place) => {
            if let Some(size) = Size::from_wh(place.width(), place.height()) {
                surface.push_transform(&Transform::from_translate(place.left(), place.top()));
                surface.draw_image(image, size);
                surface.pop();
            }
        }
    }
}

fn picture(bytes: Vec<u8>) -> Result<Image, String> {
    let read = match bytes.first() {
        Some(0x89) => Image::from_png,
        Some(0xff) => Image::from_jpeg,
        Some(b'G') => Image::from_gif,
        _ => Image::from_webp,
    };
    read(bytes.into(), true)
}

pub fn draw(note: &Note, find: impl Fn(&str) -> Option<Vec<u8>>) -> Result<Vec<u8>, String> {
    let mut writer = Writer::new();
    let title = Run {
        bits: 1,
        text: note.title.clone(),
    };
    writer.text(&[title], TITLE, MARGIN, false)?;
    writer.y += 8.0;
    for line in &note.lines {
        match &line.src {
            Some(name) => {
                let bytes = find(name).ok_or("a picture in this note is missing")?;
                writer.picture(picture(bytes)?);
            }
            None => writer.line(line)?,
        }
    }

    let mut document = Document::new();
    document.set_metadata(Metadata::new().title(note.title.clone()));
    for marks in writer.pages {
        let settings = PageSettings::from_wh(PAGE.0, PAGE.1).ok_or("the page has no size")?;
        let mut page = document.start_page_with(settings);
        let mut surface = page.surface();
        for mark in marks {
            paint(&mut surface, mark);
        }
        surface.finish();
        page.finish();
    }
    document.finish().map_err(|e| format!("{e:?}"))
}

fn file_name(title: &str) -> String {
    let safe: String = title
        .chars()
        .map(|c| {
            if c.is_control() || r#"/\:*?"<>|"#.contains(c) {
                ' '
            } else {
                c
            }
        })
        .take(60)
        .collect();
    let words: Vec<_> = safe.split_whitespace().collect();
    match words.join(" ").trim_matches(['.', ' ']) {
        "" => "Note".into(),
        name => name.into(),
    }
}

pub fn save(dir: &Path, title: &str, bytes: &[u8]) -> io::Result<String> {
    fs::create_dir_all(dir)?;
    let name = file_name(title);
    let mut count = 1;
    loop {
        let full = match count {
            1 => format!("{name}.pdf"),
            _ => format!("{name} ({count}).pdf"),
        };
        match File::create_new(dir.join(&full)) {
            Ok(mut file) => return file.write_all(bytes).map(|()| full),
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => count += 1,
            Err(error) => return Err(error),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn note(lines: &str) -> Note {
        serde_json::from_str(&format!(r#"{{"title":"Trip","lines":{lines}}}"#)).unwrap()
    }

    fn count(pdf: &[u8], what: &str) -> usize {
        String::from_utf8_lossy(pdf).matches(what).count()
    }

    #[test]
    fn a_note_becomes_a_page_with_its_picture() {
        let png = include_bytes!("../icons/32x32.png").to_vec();
        let note = note(
            r#"[
                {"kind":"text","runs":[{"bits":0,"text":"Pack "},{"bits":1,"text":"light"}]},
                {"kind":"bullet","depth":1,"runs":[{"bits":2,"text":"caf\u00e9 \u2192 \u65e5\u672c \ud83c\udf92"}]},
                {"kind":"todo","done":true,"runs":[]},
                {"kind":"image","src":"a.png"}
            ]"#,
        );
        let pdf = draw(&note, |name| (name == "a.png").then(|| png.clone())).unwrap();
        assert!(pdf.starts_with(b"%PDF-"));
        assert_eq!(count(&pdf, "/Type /Page\n") + count(&pdf, "/Type/Page/"), 1);
        assert!(count(&pdf, "/Subtype /Image") + count(&pdf, "/Subtype/Image") >= 1);
    }

    #[test]
    fn a_long_note_runs_onto_more_pages() {
        let line = r#"{"kind":"text","runs":[{"bits":0,"text":"word"}]}"#;
        let mut writer = Writer::new();
        for line in &note(&format!("[{}]", [line; 100].join(","))).lines {
            writer.line(line).unwrap();
        }
        assert_eq!(writer.pages.len(), 3);
    }

    #[test]
    fn only_checked_text_is_struck_through() {
        let strikes = |done: bool, text: &str| {
            let mut writer = Writer::new();
            let run = Run {
                bits: 0,
                text: text.into(),
            };
            writer.text(&[run], TEXT, MARGIN, done).unwrap();
            let drawn = |mark: &&Mark| matches!(mark, Mark::Drawn(..));
            writer.pages[0].iter().filter(drawn).count()
        };
        assert_eq!(strikes(true, "milk"), 1);
        assert_eq!(strikes(true, ""), 0);
        assert_eq!(strikes(false, "milk"), 0);
        assert!(strikes(true, &"word ".repeat(40)) > 1);
    }

    #[test]
    fn a_missing_picture_is_reported() {
        let note = note(r#"[{"kind":"image","src":"gone.png"}]"#);
        assert!(draw(&note, |_| None).is_err());
    }

    #[test]
    fn saving_never_replaces_a_file() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(save(dir.path(), "a/b: c?", b"1").unwrap(), "a b c.pdf");
        assert_eq!(save(dir.path(), "a/b: c?", b"2").unwrap(), "a b c (2).pdf");
        assert_eq!(fs::read(dir.path().join("a b c.pdf")).unwrap(), b"1");
        assert_eq!(save(dir.path(), " ../.. ", b"3").unwrap(), "Note.pdf");
    }
}
