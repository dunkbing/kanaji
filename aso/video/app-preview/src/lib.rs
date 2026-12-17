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
pub mod kotoshi;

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

// Matcha look, as the app's Home hero (constants/theme.ts)
const SKY_TOP: &str = "#F3F9EC";
const SKY_MID: &str = "#E6F4DA";
const SKY_BOTTOM: &str = "#CBE7B3";
const HILL: &str = "#A9D58A";
const HILL_DARK: &str = "#6FAE4C";
const TEXT: &str = "#2E3328"; // ink
const SUB: &str = "#4F6A3E";
const TINT: &str = "#47812E";
const APP_BG: &str = "#F7F8F1";
const SUNKEN: &str = "#F1F4EA";
const BORDER: &str = "#E6EADB";
const MUTED: &str = "#6A7262";

/// Captions per language: (title, subtitle) per scene. Kept short: ~8 words per
/// line, readable in 1-2 s.
struct Copy {
    font: &'static str,
    writing: (&'static str, &'static str),
    search: (&'static str, &'static str),
    stroke_order: (&'static str, &'static str),
    jlpt: (&'static str, &'static str),
    review: (&'static str, &'static str),
    outro: (&'static str, &'static str),
    badge: &'static str,
    /// Heading and reading shown above the practice canvas, as in the app.
    sho: Label,
    /// The app's wrong-direction message (without its ↻, missing from the fonts).
    wrong: &'static str,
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
            font: "Nunito",
            writing: ("Viết sai nét? Biết ngay.", "Chấm thứ tự nét, hướng viết và hình dạng"),
            search: ("Không biết chữ? Vẽ ra để tìm.", "Nhận dạng chữ viết tay ngay trên máy"),
            stroke_order: ("Xem cách viết từng nét", "Hoạt ảnh thứ tự nét cho hơn 6.000 chữ"),
            jlpt: ("Luyện đề JLPT, N5 đến N1", "Đọc và viết Kanji trong câu ví dụ"),
            review: ("Ôn đúng lúc sắp quên", "Lặp lại ngắt quãng FSRS, chuỗi ngày học"),
            outro: ("Kanaji", "Học Kanji, Luyện Viết"),
            badge: "JLPT N5–N1 · Âm Hán Việt",
            sho: Label { meaning: ("viết", "Noto Sans"), reading: ("Hán Việt: thư", "Noto Sans"), done: ("✓ Chính xác!", "Noto Sans") },
            wrong: "Sai hướng!",
        },
        "ja" => Copy {
            font: "Klee One",
            writing: ("書き間違いはすぐわかる", "向き・位置・形を画ごとにチェック"),
            search: ("読めない漢字は手書きで検索", "手書き文字を端末上で認識"),
            stroke_order: ("書き順をアニメで確認", "6,000字以上の書き順データ"),
            jlpt: ("JLPTドリル N5〜N1", "例文で漢字読み・表記を練習"),
            review: ("忘れる前に復習", "間隔反復FSRSと連続学習日数"),
            outro: ("Kanaji", "漢字の書き順・手書き練習"),
            badge: "JLPT N5〜N1対応",
            sho: Label { meaning: ("書く", "Noto Sans JP"), reading: ("音読み ショ", "Noto Sans JP"), done: ("✓ 完璧！", "Noto Sans JP") },
            wrong: "方向が違います！",
        },
        "es" => Copy {
            font: "Nunito",
            writing: ("¿Trazo mal hecho? Lo sabrás.", "Cada trazo se revisa: orden, dirección y forma"),
            search: ("¿No conoces un kanji? Dibújalo.", "Búsqueda por escritura, reconocida en tu móvil"),
            stroke_order: ("Mira cómo se escribe", "Animación del orden de trazos, más de 6.000 caracteres"),
            jlpt: ("Ejercicios JLPT, N5 a N1", "Lectura y escritura de kanji en frases de ejemplo"),
            review: ("Repasa justo antes de olvidar", "Repetición espaciada FSRS y rachas diarias"),
            outro: ("Kanaji", "Escritura de kanji y kana"),
            badge: "JLPT N5–N1 · FSRS",
            sho: Label { meaning: ("escribir", "Noto Sans"), reading: ("ショ · かく", "Noto Sans JP"), done: ("✓ ¡Perfecto!", "Noto Sans") },
            wrong: "¡Dirección incorrecta!",
        },
        "pt" => Copy {
            font: "Nunito",
            writing: ("Errou o traço? Você vai saber.", "Cada traço é corrigido: ordem, direção e forma"),
            search: ("Não sabe um kanji? Desenhe.", "Busca por escrita, reconhecida no seu celular"),
            stroke_order: ("Veja como se escreve", "Animação da ordem dos traços, mais de 6.000 caracteres"),
            jlpt: ("Exercícios JLPT, N5 a N1", "Leitura e escrita de kanji em frases de exemplo"),
            review: ("Revise antes de esquecer", "Repetição espaçada FSRS e sequências diárias"),
            outro: ("Kanaji", "Escrita de kanji e kana"),
            badge: "JLPT N5–N1 · FSRS",
            sho: Label { meaning: ("escrever", "Noto Sans"), reading: ("ショ · かく", "Noto Sans JP"), done: ("✓ Perfeito!", "Noto Sans") },
            wrong: "Direção errada!",
        },
        _ => Copy {
            font: "Nunito",
            writing: ("Wrong stroke? You'll know.", "Every stroke checked for order, direction and shape"),
            search: ("Don't know a kanji? Draw it.", "Handwriting search, recognized on your phone"),
            stroke_order: ("See how it's written", "Stroke-order animation for 6,000+ characters"),
            jlpt: ("JLPT drills, N5 to N1", "Kanji reading and spelling in example sentences"),
            review: ("Review right before you forget", "FSRS spaced repetition and daily streaks"),
            outro: ("Kanaji", "Kanji & Kana Writing"),
            badge: "JLPT N5–N1 · FSRS",
            sho: Label { meaning: ("write", "Noto Sans"), reading: ("ショ · かく", "Noto Sans JP"), done: ("✓ Perfect!", "Noto Sans") },
            wrong: "Wrong direction!",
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
    // Hills fill the bottom 42%, drawn in a 350x300 box like the app's hero
    let hills = format!("translate(0 {}) scale({} {})", H * 0.58, W / 350.0, H * 0.42 / 300.0);
    fframes::svgr!(
        <g>
            <defs>
                <linearGradient id="bg" x1="0" y1="0" x2="0.3" y2="1">
                    <stop offset="0" stop-color={SKY_TOP} />
                    <stop offset="0.4" stop-color={SKY_MID} />
                    <stop offset="1" stop-color={SKY_BOTTOM} />
                </linearGradient>
            </defs>
            <rect width={W} height={H} fill="url(#bg)" />
            <g transform={hills}>
                <path d="M0 120 Q90 60 180 100 T350 80 V300 H0z" fill={HILL} />
                <path d="M0 175 Q110 125 210 165 T350 150 V300 H0z" fill={HILL_DARK} fill-opacity="0.75" />
            </g>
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
    let sub_size = fit_size(frame, ctx, font, 700, sub, SUB_SIZE, CAPTION_MAX_W);
    let sub_y = TITLE_Y + title_size as f32 * 0.55 + sub_size as f32 * 1.2;
    fframes::svgr!(
        <g transform={Transform::translate(0.0, rise)}>
            <text x={CAPTION_X} y={TITLE_Y} font-family={font} font-size={title_size} font-weight="800" fill={TEXT} text-anchor={ANCHOR} opacity={fade}>{title}</text>
            <text x={CAPTION_X} y={sub_y} font-family={font} font-size={sub_size} font-weight="700" fill={SUB} text-anchor={ANCHOR} opacity={fade_sub}>{sub}</text>
        </g>
    )
}

/// Phone bezel with the clip's current frame on the screen.
/// The current frame of a recorded clip, filling the phone screen. Clips are
/// numbered stills (`<clip>-0001.jpg`, 30 fps, from `../prep-clips.sh`):
/// decoding the mp4 inside the parallel renderer occasionally returned no frame,
/// which flashed a blank screen for one frame.
fn clip_screen<'a>(frame: &Frame, ctx: &FFramesContext<'a, '_>, clip: &str, offset: f32) -> Svgr<'a> {
    let wanted = ((frame.seconds() + offset).max(0.0) * 30.0) as usize + 1;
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
const STROKE_GAP: f32 = 0.1;
const DRAW_SPEED: f32 = 120.0; // viewbox units per second
const HINT: &str = "#FF9800"; // the app's hint orange
const WRONG_HOLD: f32 = 1.15; // seconds the "wrong direction" overlay stays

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
fn drawing_screen<'a>(frame: &Frame, strokes: &'static [&'static [(f32, f32)]], label: Label, wrong: Option<(&'static str, &'static str)>) -> Svgr<'a> {
    // With `wrong`, the first stroke is first drawn backwards and rejected as in
    // the app (canvas dims, message, orange guide), then the character is drawn.
    let first_dur = stroke_timings(strokes).first().map(|&(_, d)| d).unwrap_or(0.5);
    let wrong_t = if wrong.is_some() { first_dur + WRONG_HOLD } else { 0.0 };
    let t_all = frame.seconds();
    let t = t_all - wrong_t;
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
        .map(|pts| fframes::svgr!(<path d={path_of(pts)} stroke={BORDER} stroke-width={3.0 * scale} fill="none" stroke-linecap="round" stroke-linejoin="round" />))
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

    let mut rejected: Vec<Svgr> = Vec::new();
    if let Some((message, font)) = wrong {
        let t0 = t_all - LEAD_IN;
        let rev: Vec<(f32, f32)> = strokes[0].iter().rev().copied().collect();
        if t0 > 0.0 && t0 < first_dur {
            let p = t0 / first_dur;
            let n = (((rev.len() - 1) as f32 * p).ceil() as usize).max(1);
            let (tx, ty) = px(rev[n]);
            rejected.push(fframes::svgr!(<path d={path_of(&rev[..=n])} stroke={INK} stroke-width={3.4 * scale} fill="none" stroke-linecap="round" stroke-linejoin="round" />));
            rejected.push(fframes::svgr!(<circle cx={tx} cy={ty} r={2.6 * scale} fill={INK} />));
        }
        let shown = t0 - first_dur;
        if shown >= 0.0 && shown < WRONG_HOLD {
            let fade = (shown / 0.12).min(1.0) * ((WRONG_HOLD - shown) / 0.2).min(1.0);
            rejected.push(fframes::svgr!(
                <g opacity={fade}>
                    <path d={path_of(strokes[0])} stroke={HINT} stroke-width={3.4 * scale} fill="none" stroke-linecap="round" stroke-linejoin="round" />
                    <rect x={cx} y={cy} width={size} height={size} rx={size * 0.04} fill="#000000" fill-opacity="0.3" />
                    <text x={cx + size / 2.0} y={cy + size / 2.0 + SCREEN_W * 0.022} font-family={font} font-size={SCREEN_W * 0.065} font-weight="800" fill="#ffffff" text-anchor="middle">{message}</text>
                </g>
            ));
        }
    }

    // Stroke progress as segments, as in the app: done = ink, current = tint
    let seg_gap = SCREEN_W * 0.008;
    let seg_w = (size - seg_gap * (strokes.len() as f32 - 1.0)) / strokes.len() as f32;
    let seg_y = cy + size + SCREEN_H * 0.035;
    let dots: Vec<Svgr> = (0..strokes.len())
        .map(|i| {
            let x = cx + i as f32 * (seg_w + seg_gap);
            let (fill, opacity) = if i < done { (TEXT, 0.75) } else if i == done { (TINT, 1.0) } else { (SUNKEN, 1.0) };
            fframes::svgr!(<rect x={x} y={seg_y} width={seg_w} height={SCREEN_W * 0.012} rx={SCREEN_W * 0.006} fill={fill} fill-opacity={opacity} />)
        })
        .collect();

    // Counter under the segments, then a badge once the character is complete.
    let all_done_at = timings.last().map(|&(s, d)| s + d).unwrap_or(0.0);
    let badge_fade = ((t - all_done_at - 0.05) / 0.25).clamp(0.0, 1.0);
    let counter_y = cy + size + SCREEN_H * 0.1;
    let badge_w = SCREEN_W * 0.46;
    let badge_h = SCREEN_W * 0.11;
    let status_size = SCREEN_W * 0.042;

    let (mid, q) = (cx + size / 2.0, size / 2.0);
    fframes::svgr!(
        <g clip-path="url(#screen)">
            <text x={SCREEN_X + SCREEN_W * 0.12} y={SCREEN_Y + SCREEN_H * 0.035} font-family="Noto Sans" font-size={status_size} font-weight="800" fill={INK}>"9:41"</text>
            <rect x={SCREEN_X + SCREEN_W * 0.36} y={SCREEN_Y + SCREEN_H * 0.012} width={SCREEN_W * 0.28} height={SCREEN_H * 0.028} rx={SCREEN_H * 0.014} fill={TEXT} />
            <text x={SCREEN_X + SCREEN_W / 2.0} y={SCREEN_Y + SCREEN_H * 0.13} font-family={label.meaning.1} font-size={SCREEN_W * 0.075} font-weight="800" fill={INK} text-anchor="middle">{label.meaning.0}</text>
            <text x={SCREEN_X + SCREEN_W / 2.0} y={SCREEN_Y + SCREEN_H * 0.17} font-family={label.reading.1} font-size={SCREEN_W * 0.04} font-weight="500" fill={MUTED} text-anchor="middle">{label.reading.0}</text>
            <rect x={cx} y={cy} width={size} height={size} rx={size * 0.06} fill="#FFFFFF" stroke={BORDER} stroke-width="2" />
            <g stroke={BORDER} stroke-width="1.2" stroke-dasharray="6 6">
                <line x1={mid} y1={cy} x2={mid} y2={cy + size} />
                <line x1={cx} y1={cy + q} x2={cx + size} y2={cy + q} />
                <line x1={cx} y1={cy} x2={cx + size} y2={cy + size} />
                <line x1={cx + size} y1={cy} x2={cx} y2={cy + size} />
            </g>
            {guide}
            {drawn}
            {rejected}
            {dots}
            <text x={SCREEN_X + SCREEN_W / 2.0} y={counter_y} font-family="Noto Sans" font-size={SCREEN_W * 0.04} font-weight="500" fill={MUTED} text-anchor="middle" opacity={1.0 - badge_fade}>{format!("{} / {}", done, strokes.len())}</text>
            <g opacity={badge_fade}>
                <rect x={SCREEN_X + (SCREEN_W - badge_w) / 2.0} y={counter_y - badge_h * 0.72} width={badge_w} height={badge_h} rx={badge_h / 2.0} fill={TINT} />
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
                    <feDropShadow dx="0" dy={SCREEN_W * 0.05} stdDeviation={SCREEN_W * 0.06} flood-color="#284619" flood-opacity="0.28" />
                </filter>
            </defs>
            <rect x={SCREEN_X - BEZEL} y={SCREEN_Y - BEZEL} width={SCREEN_W + BEZEL * 2.0} height={SCREEN_H + BEZEL * 2.0} rx={RADIUS} fill={TEXT} filter="url(#shadow)" />
            <rect x={SCREEN_X} y={SCREEN_Y} width={SCREEN_W} height={SCREEN_H} rx={RADIUS - BEZEL} fill={APP_BG} />
            {screen}
        </g>
    )
}

/// What the phone shows in a segment.
#[derive(Debug)]
pub enum Screen {
    /// A recording from `../rec-prep/<lang>/` (numbered stills), from this many
    /// seconds in (one recording can feed two scenes).
    Clip(&'static str, f32),
    /// A character drawn stroke by stroke from `strokes.rs`, optionally with a
    /// rejected backwards first stroke (message, font).
    Drawing(&'static [&'static [(f32, f32)]], Label, Option<(&'static str, &'static str)>),
}

/// A phone screen with its caption.
#[derive(Debug)]
pub struct Segment {
    screen: Screen,
    caption: (&'static str, &'static str),
    font: &'static str,
    seconds: f32,
    /// Cross-fade from the previous scene (off for the opening scene).
    fade_in: bool,
}

impl Scene for Segment {
    fn duration(&self) -> Duration<'_> {
        Duration::Seconds(self.seconds)
    }
    fn overlap(&self) -> Overlap {
        if self.fade_in { Overlap::Previous(0.35) } else { Overlap::None }
    }
    fn render_frame<'a>(&'a self, mut frame: Frame, ctx: &FFramesContext<'a, '_>) -> Svgr<'a> {
        let caption = caption(&mut frame, ctx, self.font, self.caption, 0.15);
        let screen = match &self.screen {
            Screen::Clip(clip, offset) => clip_screen(&frame, ctx, clip, *offset),
            Screen::Drawing(strokes, label, wrong) => drawing_screen(&frame, strokes, *label, *wrong),
        };
        fframes::svgr!(<g>{background()}{caption}{phone(screen)}</g>)
    }
}

/// Icon + name + tagline card (outro).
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
        let sub_size = fit_size(&mut frame, ctx, self.font, 700, self.title.1, if LANDSCAPE { 50 } else { 44 }, W * 0.84);
        let title_y = cy + icon * 0.5 + title_size as f32 * 1.05;
        let sub_y = title_y + sub_size as f32 * 1.6;
        let badge = self
            .badge
            .map(|b| {
                fframes::svgr!(
                    <text x={cx} y={sub_y + sub_size as f32 * 1.9} font-family={self.font} font-size={sub_size as f32 * 0.72} font-weight="700" fill={SUB} fill-opacity="0.85" text-anchor="middle" opacity={badge_fade}>{b}</text>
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
                <text x={cx} y={title_y} font-family="Nunito" font-size={title_size} font-weight="800" fill={TEXT} text-anchor="middle" opacity={text_fade}>{self.title.0}</text>
                <text x={cx} y={sub_y} font-family={self.font} font-size={sub_size} font-weight="700" fill={SUB} text-anchor="middle" opacity={sub_fade}>{self.title.1}</text>
                {badge}
            </g>
        )
    }
}

pub struct AppPreviewVideo {
    segments: Vec<Segment>,
    outro: Card,
}

/// The search recording (prepped, 1.25x) feeds two scenes: the pad until 学 is
/// tapped (the pad clears at ~5.0 s), then the 学 page, whose stroke-order
/// sheet is up at ~5.5 s and finishes its 8 strokes at ~12 s.
const SEARCH_END: f32 = 5.0;
const STROKE_ORDER_START: f32 = 5.5;

impl AppPreviewVideo {
    pub fn new(lang: &str) -> Self {
        let c = copy_for(lang);
        // Seconds per segment; the App Store preview must be 15-30 s in total.
        let seg = |screen, caption, seconds| Segment { screen, caption, font: c.font, seconds, fade_in: true };
        let mut segments = vec![
            // Opens on the rejected backwards stroke (the hook), then 書 in full.
            seg(Screen::Drawing(strokes::SHO, c.sho, Some((c.wrong, c.font))), c.writing, 8.9),
            seg(Screen::Clip("search", 0.0), c.search, SEARCH_END),
            seg(Screen::Clip("search", STROKE_ORDER_START), c.stroke_order, 6.8),
            // The answer is picked at ~1.5 s.
            seg(Screen::Clip("jlpt", 0.0), c.jlpt, 3.7),
            seg(Screen::Clip("home", 0.0), c.review, 2.6),
        ];
        segments[0].fade_in = false;
        Self {
            segments,
            outro: Card { title: c.outro, badge: Some(c.badge), font: c.font, seconds: 2.6, fade_in: true },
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
        let mut scenes: Vec<&dyn Scene> = self.segments.iter().map(|s| s as &dyn Scene).collect();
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
