//! Kanaji store preview: real app recordings (demo mode, auto-drawn strokes) in a
//! phone frame with localized captions.
//!
//! - default build: App Store app preview, 886x1920 portrait (6.9" slot)
//! - `--features landscape`: Google Play promo video, 1920x1080
//!
//! Clips come from `../rec-prep/<lang>/` (see `../prep-clips.sh`), loaded at runtime.
use fframes::{
    AudioMap, Color, Duration, FFramesContext, FFramesSyncedVideoFrame, FontQuery, Frame, Overlap, Scene, Scenes, Svgr,
    SyncVideoFrameInput, Transform, Video, animation::Easing, include_media_dir,
    media::{FrameConvertOptions, ResizeVideoFrame},
};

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
fn phone<'a>(frame: &Frame, ctx: &FFramesContext<'a, '_>, clip: &str) -> Svgr<'a> {
    let screen = frame
        .get_synced_video_frame(ctx, clip, &SyncVideoFrameInput { start_from: 0.0, looping: false, editor_fallback_image: None })
        .and_then(|f| {
            f.into_resized_image(&FrameConvertOptions {
                resize: ResizeVideoFrame { width: (SCREEN_W * 2.0) as u32, height: (SCREEN_H * 2.0) as u32 },
            })
        })
        .map(|img| {
            fframes::svgr!(
                <image href={img.href()} x={SCREEN_X} y={SCREEN_Y} width={SCREEN_W} height={SCREEN_H} clip-path="url(#screen)" preserveAspectRatio="xMidYMid slice" />
            )
        })
        .unwrap_or_default();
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

/// A recording on the phone with its caption.
#[derive(Debug)]
pub struct Segment {
    clip: &'static str,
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
        let phone = phone(&frame, ctx, self.clip);
        fframes::svgr!(<g>{background()}{caption}{phone}</g>)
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
        let seg = |clip, caption, seconds| Segment { clip, caption, font: c.font, seconds };
        Self {
            intro: Card { title: c.intro, badge: None, font: c.font, seconds: 2.2, fade_in: false },
            segments: vec![
                seg("writing.mp4", c.writing, 9.0),
                seg("kana.mp4", c.kana, 4.8),
                seg("stroke-order.mp4", c.stroke_order, 5.5),
                seg("home.mp4", c.review, 3.4),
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
