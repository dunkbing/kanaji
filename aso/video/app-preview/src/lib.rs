//! Kanaji store preview: a phone frame with localized captions. Writing scenes
//! are drawn from the app's stroke data (`strokes.rs`, generated from the bundled
//! DB) so the strokes animate smoothly; other scenes are real app recordings.
//!
//! - default build: App Store app preview, 886x1920 portrait (6.9" slot)
//! - `--features landscape`: Google Play promo video, 1920x1080
//!
//! Clips come from `../rec-prep/<lang>/` (see `../prep-clips.sh`), loaded at runtime.
use fframes::{
    AudioMap, Color, Duration, FFramesContext, FontQuery, Frame, Overlap, Scene, Scenes, Svgr, Transform,
    Video, animation::Easing, include_media_dir,
};

mod strokes;

include_media_dir!(pub struct AppPreviewMedia, "media");

#[cfg(not(feature = "landscape"))]
pub const WIDTH: usize = 886;
#[cfg(not(feature = "landscape"))]
pub const HEIGHT: usize = 1920;
#[cfg(feature = "landscape")]
pub const WIDTH: usize = 1920;
#[cfg(feature = "landscape")]
pub const HEIGHT: usize = 1080;

const LANDSCAPE: bool = WIDTH > HEIGHT;
const W: f32 = WIDTH as f32;
const H: f32 = HEIGHT as f32;

// Recordings are 1320x2868 (prepped to 660x1434); keep that aspect ratio.
const CLIP_ASPECT: f32 = 1434.0 / 660.0;

/// Phone screen size and position (screen rect, the bezel is drawn around it).
const SCREEN_W: f32 = if LANDSCAPE { 430.0 } else { 560.0 };
const SCREEN_H: f32 = SCREEN_W * CLIP_ASPECT;
const SCREEN_X: f32 = if LANDSCAPE { W * 0.72 - SCREEN_W / 2.0 } else { (W - SCREEN_W) / 2.0 };
const SCREEN_Y: f32 = if LANDSCAPE { (H - SCREEN_H) / 2.0 } else { 480.0 };
const BEZEL: f32 = SCREEN_W * 0.028;
const RADIUS: f32 = SCREEN_W * 0.12;

/// Caption block: centred above the phone (portrait) or left of it (landscape).
const CAPTION_X: f32 = if LANDSCAPE { W * 0.08 } else { W / 2.0 };
const CAPTION_MAX_W: f32 = if LANDSCAPE { W * 0.48 } else { W * 0.86 };
const TITLE_Y: f32 = if LANDSCAPE { H * 0.44 } else { 215.0 };
const TITLE_SIZE: usize = if LANDSCAPE { 92 } else { 70 };
const SUB_SIZE: usize = if LANDSCAPE { 44 } else { 34 };
const ANCHOR: &str = if LANDSCAPE { "start" } else { "middle" };

const GREEN_LIGHT: &str = "#5A8F68";
const GREEN: &str = "#4A7C59";
const GREEN_DARK: &str = "#2E5A3A";
const CREAM: &str = "#F3EFE7";

/// Captions per language: (title, subtitle) for intro, writing, kana, stroke order,
/// review, outro. Kept short: ~8 words per line, readable in 1-2 s.
struct Copy {
    font: &'static str,
    intro: (&'static str, &'static str),
    writing: (&'static str, &'static str),
    kana: (&'static str, &'static str),
    stroke_order: (&'static str, &'static str),
    review: (&'static str, &'static str),
    outro: (&'static str, &'static str),
    badge: &'static str,
    /// Heading and reading shown above the practice canvas, as in the app.
    sho: Label,
    kana_a: Label,
}

/// Text above the practice canvas: (text, font) for the meaning and the reading.
#[derive(Debug, Clone, Copy)]
pub struct Label {
    meaning: (&'static str, &'static str),
    reading: (&'static str, &'static str),
    /// Badge shown once every stroke is done.
    done: (&'static str, &'static str),
}

fn copy_for(lang: &str) -> Copy {
    match lang {
        "vi" => Copy {
            font: "Noto Sans",
            intro: ("Kanaji", "Luyện viết kanji & kana từng nét"),
            writing: ("Viết và được chấm ngay", "Chấm thứ tự nét, hướng viết và hình dạng"),
            kana: ("Bắt đầu với kana", "Hiragana & katakana, chấm ngay từng nét"),
            stroke_order: ("Xem cách viết từng nét", "Hoạt ảnh thứ tự nét cho hơn 6.000 chữ"),
            review: ("Ôn đúng lúc sắp quên", "Lặp lại ngắt quãng FSRS, chuỗi ngày học"),
            outro: ("Kanaji", "Học Kanji, Luyện Viết"),
            badge: "JLPT N5–N1 · Âm Hán Việt",
            sho: Label { meaning: ("viết", "Noto Sans"), reading: ("Hán Việt: thư", "Noto Sans"), done: ("✓ Chính xác!", "Noto Sans") },
            kana_a: Label { meaning: ("あ", "Noto Sans JP"), reading: ("hiragana · a", "Noto Sans"), done: ("✓ Chính xác!", "Noto Sans") },
        },
        "ja" => Copy {
            font: "Noto Sans JP",
            intro: ("Kanaji", "漢字とかなを、一画ずつ"),
            writing: ("書いたその場で判定", "向き・位置・形を画ごとにチェック"),
            kana: ("かなから始めよう", "ひらがな・カタカナもすぐ判定"),
            stroke_order: ("書き順をアニメで確認", "6,000字以上の書き順データ"),
            review: ("忘れる前に復習", "間隔反復FSRSと連続学習日数"),
            outro: ("Kanaji", "漢字の書き順・手書き練習"),
            badge: "JLPT N5〜N1対応",
            sho: Label { meaning: ("書く", "Noto Sans JP"), reading: ("音読み ショ", "Noto Sans JP"), done: ("✓ 完璧！", "Noto Sans JP") },
            kana_a: Label { meaning: ("あ", "Noto Sans JP"), reading: ("ひらがな", "Noto Sans JP"), done: ("✓ 完璧！", "Noto Sans JP") },
        },
        _ => Copy {
            font: "Noto Sans",
            intro: ("Kanaji", "Write kanji & kana, stroke by stroke"),
            writing: ("Write it. Get it checked.", "Every stroke graded for order, direction and shape"),
            kana: ("Start with kana", "Hiragana & katakana with instant feedback"),
            stroke_order: ("See how it's written", "Stroke-order animation for 6,000+ characters"),
            review: ("Review at the right moment", "FSRS spaced repetition and daily streaks"),
            outro: ("Kanaji", "Kanji & Kana Writing"),
            badge: "JLPT N5–N1 · FSRS",
            sho: Label { meaning: ("write", "Noto Sans"), reading: ("ショ · かく", "Noto Sans JP"), done: ("✓ Perfect!", "Noto Sans") },
            kana_a: Label { meaning: ("あ", "Noto Sans JP"), reading: ("hiragana · a", "Noto Sans"), done: ("✓ Perfect!", "Noto Sans") },
        },
    }
}

/// Largest font size (from `start`, stepping down) at which `text` fits `max_w`.
fn fit_size<'a>(frame: &mut Frame, ctx: &FFramesContext<'a, '_>, family: &'a str, weight: u16, text: &'a str, start: usize, max_w: f32) -> usize {
    let mut size = start;
    while size > 20 {
        let font = FontQuery { family, size, weight, ..Default::default() };
        match frame.text_width(ctx, font, text) {
            Some(w) if w as f32 > max_w => size -= 2,
            _ => break,
        }
    }
    size
}

fn background<'a>() -> Svgr<'a> {
    fframes::svgr!(
        <g>
            <defs>
                <linearGradient id="bg" x1="0" y1="0" x2="0.6" y2="1">
                    <stop offset="0" stop-color={GREEN_LIGHT} />
                    <stop offset="0.45" stop-color={GREEN} />
                    <stop offset="1" stop-color={GREEN_DARK} />
                </linearGradient>
            </defs>
            <rect width={W} height={H} fill="url(#bg)" />
            <text x={W * 0.62} y={H * 0.36} font-family="Noto Sans JP" font-size={W.max(H) * 0.34} font-weight="800" fill="#ffffff" fill-opacity="0.06">"書"</text>
            <text x={-W * 0.08} y={H * 0.95} font-family="Noto Sans JP" font-size={W.max(H) * 0.26} font-weight="800" fill="#ffffff" fill-opacity="0.06">"字"</text>
        </g>
    )
}

/// Title + subtitle, springing up and fading in from `at` seconds.
fn caption<'a>(frame: &mut Frame, ctx: &FFramesContext<'a, '_>, font: &'a str, (title, sub): (&'a str, &'a str), at: f32) -> Svgr<'a> {
    let spring = Easing::Spring { mass: 1.0, stiffness: 170.0, damping: 20.0 };
    let rise = frame.animate(&fframes::timeline!(at at, animate 36.0_f32 => 0.0, spring));
    let fade = frame.animate(&fframes::timeline!(at at => at + 0.45, animate 0.0_f32 => 1.0, Easing::EaseOut));
    let fade_sub = frame.animate(&fframes::timeline!(at at + 0.15 => at + 0.6, animate 0.0_f32 => 1.0, Easing::EaseOut));
    let title_size = fit_size(frame, ctx, font, 800, title, TITLE_SIZE, CAPTION_MAX_W);
    let sub_size = fit_size(frame, ctx, font, 500, sub, SUB_SIZE, CAPTION_MAX_W);
    let sub_y = TITLE_Y + title_size as f32 * 0.55 + sub_size as f32 * 1.2;
    fframes::svgr!(
        <g transform={Transform::translate(0.0, rise)}>
            <text x={CAPTION_X} y={TITLE_Y} font-family={font} font-size={title_size} font-weight="800" fill="#ffffff" text-anchor={ANCHOR} opacity={fade}>{title}</text>
            <text x={CAPTION_X} y={sub_y} font-family={font} font-size={sub_size} font-weight="500" fill={CREAM} text-anchor={ANCHOR} opacity={fade_sub}>{sub}</text>
        </g>
    )
}

/// Phone bezel with the clip's current frame on the screen.
/// The current frame of a recorded clip, filling the phone screen. Clips are
/// numbered stills (`<clip>-0001.jpg`, 30 fps, from `../prep-clips.sh`):
/// decoding the mp4 inside the parallel renderer occasionally returned no frame,
/// which flashed a blank screen for one frame.
fn clip_screen<'a>(frame: &Frame, ctx: &FFramesContext<'a, '_>, clip: &str) -> Svgr<'a> {
    let wanted = (frame.seconds().max(0.0) * 30.0) as usize + 1;
    // Past the last exported still, hold the last one.
    (1..=wanted)
        .rev()
        .take(300)
        .find_map(|n| ctx.get_image(format!("{clip}-{n:04}.jpg")))
        .map(|img| {
            fframes::svgr!(
                <image href={img.href()} x={SCREEN_X} y={SCREEN_Y} width={SCREEN_W} height={SCREEN_H} clip-path="url(#screen)" preserveAspectRatio="xMidYMid slice" />
            )
        })
        .unwrap_or_default()
}

const INK: &str = "#3D3D3D";
const CORRECT: &str = "#4CAF50"; // the app's correct-stroke green
const LEAD_IN: f32 = 0.6; // seconds before the first stroke starts
const STROKE_GAP: f32 = 0.18;
const DRAW_SPEED: f32 = 120.0; // viewbox units per second

/// Start time and duration of every stroke, pacing by stroke length like a hand would.
fn stroke_timings(strokes: &[&[(f32, f32)]]) -> Vec<(f32, f32)> {
    let mut t = LEAD_IN;
    strokes
        .iter()
        .map(|pts| {
            let len: f32 = pts.windows(2).map(|w| ((w[1].0 - w[0].0).powi(2) + (w[1].1 - w[0].1).powi(2)).sqrt()).sum();
            let dur = (len / DRAW_SPEED).clamp(0.28, 0.8);
            let start = t;
            t += dur + STROKE_GAP;
            (start, dur)
        })
        .collect()
}

/// The app's practice screen, redrawn: meaning + reading, the canvas with its
/// dashed grid and a faint guide, strokes drawn in order (ink, then green), and
/// progress dots.
fn drawing_screen<'a>(frame: &Frame, strokes: &'static [&'static [(f32, f32)]], label: Label) -> Svgr<'a> {
    let t = frame.seconds();
    let size = SCREEN_W * 0.9;
    let cx = SCREEN_X + (SCREEN_W - size) / 2.0;
    let cy = SCREEN_Y + SCREEN_H * 0.22;
    let scale = size / 109.0;
    let px = |(x, y): (f32, f32)| (cx + x * scale, cy + y * scale);
    let path_of = |pts: &[(f32, f32)]| {
        pts.iter()
            .enumerate()
            .map(|(i, p)| {
                let (x, y) = px(*p);
                format!("{}{x:.1} {y:.1}", if i == 0 { "M" } else { " L" })
            })
            .collect::<String>()
    };

    let guide: Vec<Svgr> = strokes
        .iter()
        .map(|pts| fframes::svgr!(<path d={path_of(pts)} stroke="#E6E0D5" stroke-width={3.0 * scale} fill="none" stroke-linecap="round" stroke-linejoin="round" />))
        .collect();

    let timings = stroke_timings(strokes);
    let mut done = 0;
    let mut drawn: Vec<Svgr> = Vec::new();
    for (pts, &(start, dur)) in strokes.iter().zip(&timings) {
        if t <= start {
            break;
        }
        let p = ((t - start) / dur).min(1.0);
        // Ease in/out so each stroke accelerates and settles like a pen.
        let eased = if p < 0.5 { 2.0 * p * p } else { 1.0 - (-2.0 * p + 2.0).powi(2) / 2.0 };
        let n = ((pts.len() - 1) as f32 * eased).floor() as usize;
        let frac = (pts.len() - 1) as f32 * eased - n as f32;
        let mut partial: Vec<(f32, f32)> = pts[..=n].to_vec();
        if n + 1 < pts.len() {
            let (a, b) = (pts[n], pts[n + 1]);
            partial.push((a.0 + (b.0 - a.0) * frac, a.1 + (b.1 - a.1) * frac));
        }
        // Once complete, the ink fades to green over 0.25 s.
        let green = ((t - start - dur) / 0.25).clamp(0.0, 1.0);
        drawn.push(fframes::svgr!(
            <g>
                <path d={path_of(&partial)} stroke={INK} stroke-width={3.4 * scale} fill="none" stroke-linecap="round" stroke-linejoin="round" opacity={1.0 - green} />
                <path d={path_of(&partial)} stroke={CORRECT} stroke-width={3.4 * scale} fill="none" stroke-linecap="round" stroke-linejoin="round" opacity={green} />
            </g>
        ));
        if p < 1.0 {
            let (tx, ty) = px(*partial.last().unwrap_or(&pts[0]));
            drawn.push(fframes::svgr!(<circle cx={tx} cy={ty} r={2.6 * scale} fill={INK} />));
        } else {
            done += 1;
        }
    }

    let dot_r = SCREEN_W * 0.012;
    let dots_w = strokes.len() as f32 * dot_r * 3.2;
    let dots: Vec<Svgr> = (0..strokes.len())
        .map(|i| {
            let x = SCREEN_X + (SCREEN_W - dots_w) / 2.0 + dot_r * 1.6 + i as f32 * dot_r * 3.2;
            let y = cy + size + SCREEN_H * 0.05;
            if i < done {
                fframes::svgr!(<circle cx={x} cy={y} r={dot_r} fill={GREEN} />)
            } else {
                fframes::svgr!(<circle cx={x} cy={y} r={dot_r * 0.85} fill="none" stroke="#A8A29E" stroke-width={dot_r * 0.3} />)
            }
        })
        .collect();

    // Counter under the dots, then a badge once the character is complete.
    let all_done_at = timings.last().map(|&(s, d)| s + d).unwrap_or(0.0);
    let badge_fade = ((t - all_done_at - 0.2) / 0.35).clamp(0.0, 1.0);
    let counter_y = cy + size + SCREEN_H * 0.1;
    let badge_w = SCREEN_W * 0.46;
    let badge_h = SCREEN_W * 0.11;
    let status_size = SCREEN_W * 0.042;

    let (mid, q) = (cx + size / 2.0, size / 2.0);
    fframes::svgr!(
        <g clip-path="url(#screen)">
            <text x={SCREEN_X + SCREEN_W * 0.12} y={SCREEN_Y + SCREEN_H * 0.035} font-family="Noto Sans" font-size={status_size} font-weight="800" fill={INK}>"9:41"</text>
            <rect x={SCREEN_X + SCREEN_W * 0.36} y={SCREEN_Y + SCREEN_H * 0.012} width={SCREEN_W * 0.28} height={SCREEN_H * 0.028} rx={SCREEN_H * 0.014} fill="#141a16" />
            <text x={SCREEN_X + SCREEN_W / 2.0} y={SCREEN_Y + SCREEN_H * 0.13} font-family={label.meaning.1} font-size={SCREEN_W * 0.075} font-weight="800" fill={INK} text-anchor="middle">{label.meaning.0}</text>
            <text x={SCREEN_X + SCREEN_W / 2.0} y={SCREEN_Y + SCREEN_H * 0.17} font-family={label.reading.1} font-size={SCREEN_W * 0.04} font-weight="500" fill="#78716C" text-anchor="middle">{label.reading.0}</text>
            <rect x={cx} y={cy} width={size} height={size} rx={size * 0.04} fill="#FBF9F4" stroke="#E8E4DB" stroke-width="1.5" />
            <g stroke="#E3DDD2" stroke-width="1.2" stroke-dasharray="6 6">
                <line x1={mid} y1={cy} x2={mid} y2={cy + size} />
                <line x1={cx} y1={cy + q} x2={cx + size} y2={cy + q} />
                <line x1={cx} y1={cy} x2={cx + size} y2={cy + size} />
                <line x1={cx + size} y1={cy} x2={cx} y2={cy + size} />
            </g>
            {guide}
            {drawn}
            {dots}
            <text x={SCREEN_X + SCREEN_W / 2.0} y={counter_y} font-family="Noto Sans" font-size={SCREEN_W * 0.04} font-weight="500" fill="#78716C" text-anchor="middle" opacity={1.0 - badge_fade}>{format!("{} / {}", done, strokes.len())}</text>
            <g opacity={badge_fade}>
                <rect x={SCREEN_X + (SCREEN_W - badge_w) / 2.0} y={counter_y - badge_h * 0.72} width={badge_w} height={badge_h} rx={badge_h / 2.0} fill={GREEN} />
                <text x={SCREEN_X + SCREEN_W / 2.0} y={counter_y + badge_h * 0.02} font-family={label.done.1} font-size={SCREEN_W * 0.048} font-weight="800" fill="#ffffff" text-anchor="middle">{label.done.0}</text>
            </g>
        </g>
    )
}

/// Phone bezel around `screen` content.
fn phone<'a>(screen: Svgr<'a>) -> Svgr<'a> {
    fframes::svgr!(
        <g>
            <defs>
                <clipPath id="screen">
                    <rect x={SCREEN_X} y={SCREEN_Y} width={SCREEN_W} height={SCREEN_H} rx={RADIUS - BEZEL} />
                </clipPath>
                <filter id="shadow" x="-30%" y="-10%" width="160%" height="130%">
                    <feDropShadow dx="0" dy={SCREEN_W * 0.05} stdDeviation={SCREEN_W * 0.06} flood-color="#0a1e12" flood-opacity="0.45" />
                </filter>
            </defs>
            <rect x={SCREEN_X - BEZEL} y={SCREEN_Y - BEZEL} width={SCREEN_W + BEZEL * 2.0} height={SCREEN_H + BEZEL * 2.0} rx={RADIUS} fill="#141a16" filter="url(#shadow)" />
            <rect x={SCREEN_X} y={SCREEN_Y} width={SCREEN_W} height={SCREEN_H} rx={RADIUS - BEZEL} fill="#F9F6F0" />
            {screen}
        </g>
    )
}

/// What the phone shows in a segment.
#[derive(Debug)]
pub enum Screen {
    /// A recording from `../rec-prep/<lang>/` (numbered stills).
    Clip(&'static str),
    /// A character drawn stroke by stroke from `strokes.rs`.
    Drawing(&'static [&'static [(f32, f32)]], Label),
}

/// A phone screen with its caption.
#[derive(Debug)]
pub struct Segment {
    screen: Screen,
    caption: (&'static str, &'static str),
    font: &'static str,
    seconds: f32,
}

impl Scene for Segment {
    fn duration(&self) -> Duration<'_> {
        Duration::Seconds(self.seconds)
    }
    fn overlap(&self) -> Overlap {
        Overlap::Previous(0.35)
    }
    fn render_frame<'a>(&'a self, mut frame: Frame, ctx: &FFramesContext<'a, '_>) -> Svgr<'a> {
        let caption = caption(&mut frame, ctx, self.font, self.caption, 0.15);
        let screen = match &self.screen {
            Screen::Clip(clip) => clip_screen(&frame, ctx, clip),
            Screen::Drawing(strokes, label) => drawing_screen(&frame, strokes, *label),
        };
        fframes::svgr!(<g>{background()}{caption}{phone(screen)}</g>)
    }
}

/// Icon + name + tagline card (intro and outro).
#[derive(Debug)]
pub struct Card {
    title: (&'static str, &'static str),
    badge: Option<&'static str>,
    font: &'static str,
    seconds: f32,
    fade_in: bool,
}

impl Scene for Card {
    fn duration(&self) -> Duration<'_> {
        Duration::Seconds(self.seconds)
    }
    fn overlap(&self) -> Overlap {
        if self.fade_in { Overlap::Previous(0.35) } else { Overlap::None }
    }
    fn render_frame<'a>(&'a self, mut frame: Frame, ctx: &FFramesContext<'a, '_>) -> Svgr<'a> {
        let spring = Easing::Spring { mass: 1.0, stiffness: 160.0, damping: 16.0 };
        let icon_scale = frame.animate(&fframes::timeline!(at 0.1, animate 0.6_f32 => 1.0, spring));
        let icon_fade = frame.animate(&fframes::timeline!(at 0.1 => 0.45, animate 0.0_f32 => 1.0, Easing::EaseOut));
        let text_fade = frame.animate(&fframes::timeline!(at 0.35 => 0.8, animate 0.0_f32 => 1.0, Easing::EaseOut));
        let sub_fade = frame.animate(&fframes::timeline!(at 0.55 => 1.0, animate 0.0_f32 => 1.0, Easing::EaseOut));
        let badge_fade = frame.animate(&fframes::timeline!(at 0.8 => 1.2, animate 0.0_f32 => 1.0, Easing::EaseOut));

        let icon = if LANDSCAPE { 220.0 } else { 260.0 };
        let (cx, cy) = (W / 2.0, H * if LANDSCAPE { 0.36 } else { 0.38 });
        let title_size = if LANDSCAPE { 120 } else { 116 };
        let sub_size = fit_size(&mut frame, ctx, self.font, 500, self.title.1, if LANDSCAPE { 50 } else { 44 }, W * 0.84);
        let title_y = cy + icon * 0.5 + title_size as f32 * 1.05;
        let sub_y = title_y + sub_size as f32 * 1.6;
        let badge = self
            .badge
            .map(|b| {
                fframes::svgr!(
                    <text x={cx} y={sub_y + sub_size as f32 * 1.9} font-family={self.font} font-size={sub_size as f32 * 0.72} font-weight="500" fill={CREAM} fill-opacity="0.85" text-anchor="middle" opacity={badge_fade}>{b}</text>
                )
            })
            .unwrap_or_default();
        let icon_img = ctx
            .get_image("icon.png")
            .map(|img| {
                let s = icon * icon_scale;
                fframes::svgr!(
                    <g opacity={icon_fade}>
                        <defs>
                            <clipPath id="icon"><rect x={cx - s / 2.0} y={cy - s / 2.0} width={s} height={s} rx={s * 0.23} /></clipPath>
                        </defs>
                        <image href={img.href()} x={cx - s / 2.0} y={cy - s / 2.0} width={s} height={s} clip-path="url(#icon)" />
                    </g>
                )
            })
            .unwrap_or_default();

        fframes::svgr!(
            <g>
                {background()}
                {icon_img}
                <text x={cx} y={title_y} font-family="Noto Sans" font-size={title_size} font-weight="800" fill="#ffffff" text-anchor="middle" opacity={text_fade}>{self.title.0}</text>
                <text x={cx} y={sub_y} font-family={self.font} font-size={sub_size} font-weight="500" fill={CREAM} text-anchor="middle" opacity={sub_fade}>{self.title.1}</text>
                {badge}
            </g>
        )
    }
}

pub struct AppPreviewVideo {
    intro: Card,
    segments: Vec<Segment>,
    outro: Card,
}

impl AppPreviewVideo {
    pub fn new(lang: &str) -> Self {
        let c = copy_for(lang);
        // Seconds per segment; the App Store preview must be 15-30 s in total.
        let seg = |screen, caption, seconds| Segment { screen, caption, font: c.font, seconds };
        Self {
            intro: Card { title: c.intro, badge: None, font: c.font, seconds: 2.2, fade_in: false },
            segments: vec![
                seg(Screen::Drawing(strokes::SHO, c.sho), c.writing, 9.0),
                seg(Screen::Drawing(strokes::HIRAGANA_A, c.kana_a), c.kana, 4.8),
                // Long enough for all 10 strokes to finish (~6.1 s at 1.6x) before the app loops.
                seg(Screen::Clip("stroke-order"), c.stroke_order, 6.6),
                seg(Screen::Clip("home"), c.review, 3.4),
            ],
            outro: Card { title: c.outro, badge: Some(c.badge), font: c.font, seconds: 3.0, fade_in: true },
        }
    }
}

impl std::fmt::Debug for AppPreviewVideo {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("AppPreviewVideo").finish()
    }
}

impl Video for AppPreviewVideo {
    const FPS: usize = 30;
    const WIDTH: usize = WIDTH;
    const HEIGHT: usize = HEIGHT;
    const BACKGROUND_COLOR: Color = Color::BLACK;

    fn duration(&self) -> Duration<'_> {
        Duration::Auto
    }

    fn audio(&self) -> AudioMap<'_> {
        // Silent; render.sh muxes a silent AAC track (App Store previews need one).
        AudioMap::none()
    }

    fn define_scenes(&self) -> Scenes<'_> {
        let mut scenes: Vec<&dyn Scene> = vec![&self.intro];
        scenes.extend(self.segments.iter().map(|s| s as &dyn Scene));
        scenes.push(&self.outro);
        Scenes::from(scenes)
    }

    fn render_frame<'a>(&'a self, frame: Frame, ctx: &FFramesContext<'a, '_>) -> Svgr<'a> {
        fframes::svgr!(
            <svg xmlns="http://www.w3.org/2000/svg" viewBox={format!("0 0 {WIDTH} {HEIGHT}")} width={WIDTH} height={HEIGHT}>
                {ctx.render_scenes(&frame)}
            </svg>
        )
    }
}
