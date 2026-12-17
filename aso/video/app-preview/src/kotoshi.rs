//! TikTok short: Japan's kanji of the year 2026 is 嵐 (storm). 1080x1920, ~42 s.
//!
//! Facts from kanken.or.jp/kotoshinokanji/former/2026.html (announced 2026-12-14):
//! 嵐 45,473 of 218,570 votes; 2nd 高 17,076, 3rd 雨 11,606, 4th 漏 8,753;
//! reasons include 値上げの嵐, 感動の嵐 (りくりゅう's gold) and ARASHI ending after 26.5 years.
//! Readings ラン/あらし from the app DB. Audio comes from `kotoshi-audio.sh`.
use crate::strokes::ARASHI;
use fframes::{
    AudioMap, AudioTimestamp::Eof, AudioTimestamp::Second, AudioTrack, Color, Duration, FFramesContext, FontQuery,
    Frame, Scene, Scenes, Svgr, Transform, Video, animation::Easing,
};

pub const WIDTH: usize = 1080;
pub const HEIGHT: usize = 1920;
const W: f32 = WIDTH as f32;
const H: f32 = HEIGHT as f32;
const CX: f32 = W / 2.0;

// Night storm: navy sky, washi-white ink, hanko red, rain blue.
const BG_TOP: &str = "#0A1120";
const BG_BOTTOM: &str = "#1B2B47";
const INK: &str = "#F3EEE4";
const RED: &str = "#E5483B";
const BLUE: &str = "#8DB3D9";
const MUTED: &str = "#9AA7BA";

const EN: &str = "Noto Sans JP"; // covers Latin, kana and ·, so mixed lines never fall back
const JP: &str = "Noto Sans JP";
const KANA: &str = "Klee One";

// The kanji canvas, shared by Hook (empty box) and Kanji so the cut is seamless.
const BOX: f32 = 640.0;
const BOX_X: f32 = (W - BOX) / 2.0;
const BOX_Y: f32 = 680.0;
const S: f32 = BOX / 109.0; // KanjiVG viewbox -> px

/// Scene lengths in seconds, in order (Hook, Kanji, Readings, Why, Ranks, Outro).
const LENGTHS: [f32; 6] = [3.0, 13.0, 6.0, 10.0, 5.0, 5.0];
const KANJI_AT: f32 = LENGTHS[0];
/// Inside the Kanji scene: when the last stroke lands and the seal stamps.
const STAMP: f32 = 5.0;
const SPLIT: f32 = 7.2;
const MERGE: f32 = 10.2;
const SPRING: Easing = Easing::Spring { mass: 1.0, stiffness: 170.0, damping: 18.0 };

fn fade_in(f: &Frame, at: f32, dur: f32) -> f32 {
    f.animate(&fframes::timeline!(at at => at + dur, animate 0.0_f32 => 1.0, Easing::EaseOut))
}
fn fade_out(f: &Frame, at: f32) -> f32 {
    f.animate(&fframes::timeline!(at at => at + 0.25, animate 1.0_f32 => 0.0, Easing::EaseIn))
}
/// Spring from `from` px to 0, starting at `at`.
fn rise(f: &Frame, at: f32, from: f32) -> f32 {
    f.animate(&fframes::timeline!(at at, animate from => 0.0_f32, SPRING))
}
/// 0 -> 1 with the spring (for splits, scales).
fn spring01(f: &Frame, at: f32) -> f32 {
    1.0 - rise(f, at, 1.0)
}

fn thousands(n: u32) -> String {
    let s = n.to_string();
    let mut out = String::new();
    for (i, c) in s.chars().enumerate() {
        if i > 0 && (s.len() - i) % 3 == 0 {
            out.push(',');
        }
        out.push(c);
    }
    out
}

/// Centered line that springs up from 50 px and fades in at `at`, gone by `exit`.
fn line<'a>(f: &Frame, y: f32, size: f32, weight: u16, family: &'static str, fill: &'static str, text: String, at: f32, exit: f32) -> Svgr<'a> {
    let op = fade_in(f, at, 0.35) * fade_out(f, exit);
    let dy = rise(f, at, 50.0);
    fframes::svgr!(
        <text x={CX} y={y + dy} font-family={family} font-size={size} font-weight={weight} fill={fill} text-anchor="middle" opacity={op}>{text}</text>
    )
}

/// The red 今年の漢字 2026 pill at the top.
fn pill<'a>(f: &mut Frame, ctx: &FFramesContext<'a, '_>, op: f32) -> Svgr<'a> {
    let label = "今年の漢字 2026";
    let tw = f.text_width(ctx, FontQuery { family: JP, size: 42, weight: 800, ..Default::default() }, label).unwrap_or(330) as f32;
    let w = tw + 64.0;
    fframes::svgr!(
        <g opacity={op}>
            <rect x={CX - w / 2.0} y="262" width={w} height="74" rx="37" fill={RED} />
            <text x={CX} y="314" font-family={JP} font-size="42" font-weight="800" fill={INK} text-anchor="middle">{label}</text>
        </g>
    )
}

/// The empty practice box with a dashed cross, like the app's canvas.
fn kanji_box<'a>(op: f32) -> Svgr<'a> {
    fframes::svgr!(
        <g opacity={op}>
            <rect x={BOX_X} y={BOX_Y} width={BOX} height={BOX} rx="40" fill="#FFFFFF" fill-opacity="0.04" stroke={INK} stroke-opacity="0.22" stroke-width="3" />
            <g stroke={INK} stroke-opacity="0.14" stroke-width="2" stroke-dasharray="14 14">
                <line x1={CX} y1={BOX_Y + 30.0} x2={CX} y2={BOX_Y + BOX - 30.0} />
                <line x1={BOX_X + 30.0} y1={BOX_Y + BOX / 2.0} x2={BOX_X + BOX - 30.0} y2={BOX_Y + BOX / 2.0} />
            </g>
        </g>
    )
}

/// Start and duration of each of 嵐's strokes: paced by length like a hand,
/// then scaled so the whole character takes `total` seconds from `lead`.
fn stroke_timings(lead: f32, total: f32) -> Vec<(f32, f32)> {
    let gap = 0.07;
    let raw: Vec<f32> = ARASHI
        .iter()
        .map(|pts| {
            let len: f32 = pts.windows(2).map(|w| ((w[1].0 - w[0].0).powi(2) + (w[1].1 - w[0].1).powi(2)).sqrt()).sum();
            (len / 120.0).clamp(0.2, 0.6)
        })
        .collect();
    let sum: f32 = raw.iter().sum::<f32>() + gap * (raw.len() as f32 - 1.0);
    let k = total / sum;
    let mut t = lead;
    raw.iter()
        .map(|d| {
            let start = t;
            t += (d + gap) * k;
            (start, d * k)
        })
        .collect()
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum Kind {
    Hook,
    Kanji,
    Readings,
    Why,
    Ranks,
    Outro,
}

#[derive(Debug)]
pub struct Shot {
    kind: Kind,
    timings: Vec<(f32, f32)>,
}

impl Scene for Shot {
    fn name(&self) -> &'static str {
        match self.kind {
            Kind::Hook => "Hook",
            Kind::Kanji => "Kanji",
            Kind::Readings => "Readings",
            Kind::Why => "Why",
            Kind::Ranks => "Ranks",
            Kind::Outro => "Outro",
        }
    }

    fn duration(&self) -> Duration<'_> {
        Duration::Seconds(LENGTHS[self.kind as usize])
    }

    fn audio(&self) -> AudioMap<'_> {
        let fx = |file: &'static str, at: f32, db: f32| AudioTrack::new(file, Second(at)..Eof).gain_db(db);
        let vo = |file: &'static str, at: f32| AudioTrack::new(file, Second(at)..Eof).voice();
        let mut tracks: Vec<AudioTrack> = match self.kind {
            Kind::Hook => {
                let mut v: Vec<AudioTrack> = (0..11).map(|i| fx("tick.wav", 0.3 + i as f32 * 0.2, -14.0)).collect();
                v.push(vo("kotoshi.wav", 0.8)); // "this year's kanji is..." leads into the reveal
                v
            }
            Kind::Kanji => {
                let mut v: Vec<AudioTrack> = self.timings.iter().map(|&(s, _)| fx("swish.wav", s, -24.0)).collect();
                v.extend([
                    fx("thud.wav", STAMP, -8.0),
                    vo("arashi.wav", STAMP + 0.5),
                    fx("swish.wav", SPLIT - 0.1, -12.0),
                    vo("yama.wav", SPLIT + 0.4),
                    vo("kaze.wav", SPLIT + 1.3),
                    fx("swish.wav", MERGE - 0.1, -12.0),
                    vo("arashi.wav", MERGE + 0.7),
                ]);
                v
            }
            Kind::Readings => vec![fx("swish.wav", 0.2, -14.0), vo("arashi.wav", 0.7), fx("swish.wav", 2.3, -14.0), vo("ran.wav", 2.8)],
            Kind::Why => {
                let mut v = vec![vo("neage.wav", 1.2), vo("kandou.wav", 4.3), vo("arashi.wav", 7.3)];
                v.extend([0.85, 3.95, 6.95].map(|t| fx("swish.wav", t, -14.0)));
                v
            }
            Kind::Ranks => (0..4).map(|i| fx("tick.wav", 0.35 + i as f32 * 0.15, -16.0)).collect(),
            Kind::Outro => vec![vo("yoiotoshi.wav", 1.6)],
        };
        tracks.shrink_to_fit();
        AudioMap::from(tracks)
    }

    fn render_frame<'a>(&'a self, mut frame: Frame, ctx: &FFramesContext<'a, '_>) -> Svgr<'a> {
        let f = &mut frame;
        let end = LENGTHS[self.kind as usize] - 0.3;
        match self.kind {
            Kind::Hook => hook(f, ctx, end),
            Kind::Kanji => kanji(f, ctx, &self.timings),
            Kind::Readings => readings(f, end),
            Kind::Why => why(f, end),
            Kind::Ranks => ranks(f, end),
            Kind::Outro => outro(f, ctx),
        }
    }
}

fn hook<'a>(f: &mut Frame, ctx: &FFramesContext<'a, '_>, end: f32) -> Svgr<'a> {
    let t = f.seconds();
    // Visible on frame 0; the second line punches in right after.
    let l2 = fade_in(f, 0.12, 0.3) * fade_out(f, end);
    let l2_dy = rise(f, 0.12, 40.0);
    let l1 = fade_out(f, end);
    let votes = f.animate(&fframes::timeline!(at 0.3 => 2.3, animate 0.0_f32 => 218_570.0, Easing::EaseOut));
    let counter_op = fade_in(f, 0.25, 0.3) * fade_out(f, end);
    let q_op = 0.55 * fade_out(f, end - 0.15);
    let q_scale = 1.0 + 0.04 * (t * 5.0).sin();
    let q = format!("translate({} {}) scale({q_scale})", CX * (1.0 - q_scale), (BOX_Y + BOX / 2.0) * (1.0 - q_scale));
    fframes::svgr!(
        <g>
            {pill(f, ctx, 1.0)}
            <text x={CX} y="470" font-family={EN} font-size="78" font-weight="800" fill={INK} text-anchor="middle" opacity={l1}>"Japan just voted on"</text>
            <text x={CX} y={580.0 + l2_dy} font-family={EN} font-size="96" font-weight="800" fill={INK} text-anchor="middle" opacity={l2}>
                <tspan fill={RED}>"ONE"</tspan>" kanji for 2026"
            </text>
            {kanji_box(1.0)}
            <g transform={q} opacity={q_op}>
                <text x={CX} y={BOX_Y + BOX / 2.0 + 125.0} font-family={EN} font-size="360" font-weight="800" fill={MUTED} text-anchor="middle">"?"</text>
            </g>
            <g opacity={counter_op}>
                <text x={CX + 150.0} y="1450" font-family={EN} font-size="68" font-weight="800" fill={INK} text-anchor="end">{thousands(votes as u32)}</text>
                <text x={CX + 170.0} y="1450" font-family={EN} font-size="52" font-weight="500" fill={MUTED}>"votes"</text>
            </g>
        </g>
    )
}

fn kanji<'a>(f: &mut Frame, ctx: &FFramesContext<'a, '_>, timings: &[(f32, f32)]) -> Svgr<'a> {
    let t = f.seconds();
    let split = spring01(f, SPLIT) - spring01(f, MERGE);
    let blue = fade_in(f, SPLIT, 0.4) - fade_in(f, MERGE, 0.4);
    let all_out = fade_out(f, 12.7);

    let mut strokes: Vec<Svgr> = Vec::new();
    for (i, (pts, &(start, dur))) in ARASHI.iter().zip(timings).enumerate() {
        if t <= start {
            break;
        }
        let p = ((t - start) / dur).min(1.0);
        let eased = if p < 0.5 { 2.0 * p * p } else { 1.0 - (-2.0 * p + 2.0).powi(2) / 2.0 };
        let pos = (pts.len() - 1) as f32 * eased;
        let n = pos.floor() as usize;
        let mut partial: Vec<(f32, f32)> = pts[..=n].to_vec();
        if n + 1 < pts.len() {
            let (a, b) = (pts[n], pts[n + 1]);
            let fr = pos - n as f32;
            partial.push((a.0 + (b.0 - a.0) * fr, a.1 + (b.1 - a.1) * fr));
        }
        // 山 (strokes 1-3) lifts, 風 (4-12) drops, while the parts are explained.
        let is_yama = i < 3;
        let dy = if is_yama { -150.0 * split } else { 90.0 * split };
        let d: String = partial
            .iter()
            .enumerate()
            .map(|(j, (x, y))| format!("{}{:.1} {:.1}", if j == 0 { "M" } else { " L" }, BOX_X + x * S, BOX_Y + y * S + dy))
            .collect();
        let tint = if is_yama { blue } else { 0.0 };
        strokes.push(fframes::svgr!(
            <g>
                <path d={d.clone()} stroke={INK} stroke-width={4.6 * S} fill="none" stroke-linecap="round" stroke-linejoin="round" opacity={1.0 - tint} />
                <path d={d} stroke={BLUE} stroke-width={4.6 * S} fill="none" stroke-linecap="round" stroke-linejoin="round" opacity={tint} />
            </g>
        ));
        if p < 1.0 {
            if let Some(&(x, y)) = partial.last() {
                strokes.push(fframes::svgr!(<circle cx={BOX_X + x * S} cy={BOX_Y + y * S} r={3.4 * S} fill={RED} />));
            }
        }
    }

    // Hanko seal stamps on with the last stroke.
    let seal_s = 1.6 - 0.6 * spring01(f, STAMP);
    let seal_op = fade_in(f, STAMP, 0.08) * fade_out(f, SPLIT - 0.2);
    let (sx, sy) = (BOX_X + BOX - 40.0, BOX_Y + BOX - 40.0);
    let seal = format!("translate({sx} {sy}) rotate(-8) scale({seal_s})");

    fframes::svgr!(
        <g opacity={all_out}>
            {pill(f, ctx, fade_out(f, SPLIT - 0.2))}
            {kanji_box(fade_out(f, SPLIT - 0.2))}
            {strokes}
            <g transform={seal} opacity={seal_op}>
                <rect x="-80" y="-80" width="160" height="160" rx="22" fill={RED} />
                <rect x="-68" y="-68" width="136" height="136" rx="14" fill="none" stroke={INK} stroke-opacity="0.7" stroke-width="4" />
                <text x="0" y="26" font-family={JP} font-size="74" font-weight="800" fill={INK} text-anchor="middle">"1位"</text>
            </g>
            {line(f, 600.0, 58.0, 800, EN, MUTED, String::from("45,473 votes"), STAMP + 0.2, SPLIT - 0.2)}
            <g opacity={fade_in(f, STAMP + 0.5, 0.35) * fade_out(f, SPLIT - 0.2)}>
                <text x={CX} y={1450.0 + rise(f, STAMP + 0.5, 50.0)} font-family={EN} font-size="84" font-weight="800" fill={INK} text-anchor="middle">"arashi"<tspan fill={BLUE}>" · storm"</tspan></text>
            </g>
            <g opacity={fade_in(f, SPLIT + 0.3, 0.35) * fade_out(f, MERGE - 0.2)}>
                <text x={CX} y={560.0 + rise(f, SPLIT + 0.3, 40.0)} font-family={EN} font-size="62" font-weight="800" fill={BLUE} text-anchor="middle"><tspan font-family={JP}>"山 "</tspan>"yama · mountain"</text>
            </g>
            <g opacity={fade_in(f, SPLIT + 1.2, 0.35) * fade_out(f, MERGE - 0.2)}>
                <text x={CX} y={1470.0 + rise(f, SPLIT + 1.2, 40.0)} font-family={EN} font-size="62" font-weight="800" fill={INK} text-anchor="middle"><tspan font-family={JP}>"風 "</tspan>"kaze · wind"</text>
            </g>
            {line(f, 590.0, 48.0, 500, EN, MUTED, String::from("Remember it as"), MERGE + 0.4, 99.0)}
            <g opacity={fade_in(f, MERGE + 0.6, 0.35)}>
                <text x={CX} y={1450.0 + rise(f, MERGE + 0.6, 40.0)} font-family={EN} font-size="68" font-weight="800" fill={INK} text-anchor="middle">"mountain + wind = "<tspan fill={RED}>"storm"</tspan></text>
            </g>
        </g>
    )
}

/// A reading card: big kana, romaji, an example word, a type tag; slides in from the right.
fn reading_card<'a>(f: &Frame, y: f32, at: f32, end: f32, kana: &'static str, romaji: &'static str, tag: &'static str, ex_jp: &'static str, ex_en: &'static str) -> Svgr<'a> {
    let dx = rise(f, at, 140.0);
    let op = fade_in(f, at, 0.3) * fade_out(f, end);
    let x = 130.0;
    fframes::svgr!(
        <g transform={Transform::translate(dx, 0.0)} opacity={op}>
            <rect x="86" y={y} width={W - 172.0} height="400" rx="40" fill="#FFFFFF" fill-opacity="0.06" stroke={INK} stroke-opacity="0.12" stroke-width="2" />
            <text x={W - 130.0} y={y + 78.0} font-family={EN} font-size="34" font-weight="800" fill={RED} text-anchor="end" letter-spacing="4">{tag}</text>
            <text x={x} y={y + 190.0} font-family={KANA} font-size="150" font-weight="600" fill={INK}>{kana}</text>
            <text x={x} y={y + 275.0} font-family={EN} font-size="60" font-weight="800" fill={BLUE}>{romaji}</text>
            <text x={x} y={y + 350.0} font-family={EN} font-size="42" font-weight="500" fill={MUTED}><tspan font-family={JP} fill={INK}>{ex_jp}</tspan>{ex_en}</text>
        </g>
    )
}

fn readings<'a>(f: &mut Frame, end: f32) -> Svgr<'a> {
    fframes::svgr!(
        <g>
            <g opacity={fade_in(f, 0.0, 0.3) * fade_out(f, end)}>
                <text x={CX} y={360.0 + rise(f, 0.0, 40.0)} font-family={EN} font-size="72" font-weight="800" fill={INK} text-anchor="middle">"Two ways to read "<tspan font-family={JP}>"嵐"</tspan></text>
            </g>
            {reading_card(f, 480.0, 0.3, end, "あらし", "arashi", "KUN'YOMI", "砂嵐 ", "sunaarashi · sandstorm")}
            {reading_card(f, 940.0, 2.4, end, "ラン", "ran", "ON'YOMI", "青嵐 ", "seiran · fresh summer wind")}
        </g>
    )
}

fn why<'a>(f: &mut Frame, end: f32) -> Svgr<'a> {
    // (phrase, kana, english, note, start)
    let beats: [(&str, &str, &str, &str, f32); 3] = [
        ("値上げの嵐", "ねあげのあらし", "a storm of price hikes", "Prices kept climbing all year", 0.9),
        ("感動の嵐", "かんどうのあらし", "a storm of emotion", "Olympic gold for skaters Riku & Ryu", 4.0),
        ("嵐", "あらし", "ARASHI, the idol group", "said goodbye after 26 years", 7.0),
    ];
    let mut shown: Vec<Svgr> = Vec::new();
    for (i, &(jp, kana, en, note, at)) in beats.iter().enumerate() {
        let exit = beats.get(i + 1).map(|b| b.4 - 0.3).unwrap_or(end);
        let op = fade_in(f, at, 0.35) * fade_out(f, exit);
        if op <= 0.0 {
            continue;
        }
        let dy = rise(f, at, 80.0) - 60.0 * (1.0 - fade_out(f, exit));
        let en_op = fade_in(f, at + 0.5, 0.35);
        shown.push(fframes::svgr!(
            <g transform={Transform::translate(0.0, dy)} opacity={op}>
                <text x={CX} y="780" font-family={JP} font-size="140" font-weight="800" fill={INK} text-anchor="middle">{jp}</text>
                <text x={CX} y="880" font-family={KANA} font-size="56" font-weight="600" fill={BLUE} text-anchor="middle">{kana}</text>
                <g opacity={en_op}>
                    <text x={CX} y="990" font-family={EN} font-size="62" font-weight="800" fill={INK} text-anchor="middle">{en}</text>
                    <text x={CX} y="1060" font-family={EN} font-size="40" font-weight="500" fill={MUTED} text-anchor="middle">{note}</text>
                </g>
            </g>
        ));
    }
    let pat_op = fade_in(f, 2.6, 0.4) * fade_out(f, end);
    let pat_dy = rise(f, 2.6, 40.0);
    fframes::svgr!(
        <g>
            {line(f, 360.0, 84.0, 800, EN, INK, String::from("Why 嵐?"), 0.0, end)}
            {line(f, 440.0, 46.0, 500, EN, MUTED, String::from("Japan said 2026 was a storm of…"), 0.3, end)}
            {shown}
            <g transform={Transform::translate(0.0, pat_dy)} opacity={pat_op}>
                <rect x="150" y="1270" width={W - 300.0} height="130" rx="65" fill={RED} fill-opacity="0.14" stroke={RED} stroke-width="3" />
                <text x={CX} y="1352" font-family={JP} font-size="54" font-weight="800" fill={INK} text-anchor="middle">"〇〇の嵐"<tspan font-family={EN} fill={MUTED}>" = a storm of 〇〇"</tspan></text>
            </g>
        </g>
    )
}

fn ranks<'a>(f: &mut Frame, end: f32) -> Svgr<'a> {
    let rows: [(&str, &str, u32); 4] = [("嵐", "storm", 45_473), ("高", "high (prices)", 17_076), ("雨", "rain", 11_606), ("漏", "leak (data)", 8_753)];
    let mut out: Vec<Svgr> = Vec::new();
    for (i, &(k, meaning, votes)) in rows.iter().enumerate() {
        let at = 0.35 + i as f32 * 0.15;
        let y = 560.0 + i as f32 * 240.0;
        let op = fade_in(f, at, 0.3) * fade_out(f, end);
        let dx = rise(f, at, -80.0);
        let grow = f.animate(&fframes::timeline!(at at + 0.15 => at + 0.85, animate 0.0_f32 => 1.0, Easing::EaseInOut));
        let bar_w = (540.0 * votes as f32 / 45_473.0 * grow).max(0.5);
        let color = if i == 0 { RED } else { BLUE };
        out.push(fframes::svgr!(
            <g transform={Transform::translate(dx, 0.0)} opacity={op}>
                <text x="120" y={y + 20.0} font-family={EN} font-size="44" font-weight="800" fill={MUTED} text-anchor="middle">{(i + 1).to_string()}</text>
                <text x="250" y={y + 45.0} font-family={JP} font-size="130" font-weight="800" fill={INK} text-anchor="middle">{k}</text>
                <text x="360" y={y - 12.0} font-family={EN} font-size="46" font-weight="800" fill={INK}>{meaning}<tspan fill={MUTED} font-weight="500">{format!("  {}", thousands(votes))}</tspan></text>
                <rect x="360" y={y + 16.0} width={bar_w} height="30" rx="15" fill={color} />
            </g>
        ));
    }
    fframes::svgr!(
        <g>
            {line(f, 340.0, 76.0, 800, EN, INK, String::from("How Japan voted"), 0.0, end)}
            {line(f, 415.0, 44.0, 500, EN, MUTED, String::from("218,570 votes in total"), 0.15, end)}
            {out}
        </g>
    )
}

fn outro<'a>(f: &mut Frame, ctx: &FFramesContext<'a, '_>) -> Svgr<'a> {
    let brand = "Kanaji · write kanji stroke by stroke";
    let tw = f.text_width(ctx, FontQuery { family: EN, size: 38, weight: 500, ..Default::default() }, brand).unwrap_or(640) as f32;
    let icon = 76.0;
    let bx = (W - (icon + 22.0 + tw)) / 2.0;
    let brand_op = fade_in(f, 2.6, 0.4);
    let icon_img = ctx.get_image("icon.png").map(|img| {
        fframes::svgr!(<image href={img.href()} x={bx} y="1352" width={icon} height={icon} />)
    });
    let greet_s = 0.85 + 0.15 * spring01(f, 1.4);
    let greet = format!("translate({} {}) scale({greet_s})", CX * (1.0 - greet_s), 1080.0 * (1.0 - greet_s));
    fframes::svgr!(
        <g>
            <g opacity={fade_in(f, 0.0, 0.3)}>
                <text x={CX} y={640.0 + rise(f, 0.0, 50.0)} font-family={EN} font-size="84" font-weight="800" fill={INK} text-anchor="middle">"What's "<tspan fill={RED}>"YOUR"</tspan>" kanji"</text>
            </g>
            {line(f, 745.0, 84.0, 800, EN, INK, String::from("for 2026?"), 0.1, 99.0)}
            {line(f, 840.0, 46.0, 500, EN, MUTED, String::from("Write it in the comments"), 0.6, 99.0)}
            <g transform={greet} opacity={fade_in(f, 1.4, 0.3)}>
                <text x={CX} y="1080" font-family={KANA} font-size="124" font-weight="600" fill={RED} text-anchor="middle">"よいお年を！"</text>
            </g>
            {line(f, 1165.0, 44.0, 500, EN, BLUE, String::from("yoi otoshi o · have a good new year"), 1.8, 99.0)}
            <g opacity={brand_op}>
                {icon_img}
                <text x={bx + icon + 22.0} y="1403" font-family={EN} font-size="38" font-weight="500" fill={MUTED}>{brand}</text>
            </g>
        </g>
    )
}

/// One rain streak: start x, phase, fall speed (px/s), length, opacity.
#[derive(Debug, Clone, Copy)]
struct Drop(f32, f32, f32, f32, f32);

pub struct KotoshiVideo {
    shots: Vec<Shot>,
    rain: Vec<Drop>,
}

impl std::fmt::Debug for KotoshiVideo {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("KotoshiVideo").finish()
    }
}

impl Default for KotoshiVideo {
    fn default() -> Self {
        let timings = stroke_timings(0.5, STAMP - 0.6);
        let shots = [Kind::Hook, Kind::Kanji, Kind::Readings, Kind::Why, Kind::Ranks, Kind::Outro]
            .into_iter()
            .map(|kind| Shot { kind, timings: timings.clone() })
            .collect();
        // Deterministic pseudo-random rain (LCG).
        let mut seed: u32 = 0x2026;
        let mut rnd = || {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (seed >> 8) as f32 / (1u32 << 24) as f32
        };
        let rain = (0..110)
            .map(|_| Drop(rnd() * (W + 400.0) - 300.0, rnd() * (H + 400.0), 1500.0 + rnd() * 900.0, 50.0 + rnd() * 90.0, 0.10 + rnd() * 0.22))
            .collect();
        Self { shots, rain }
    }
}

/// How hard it rains at global second `g`: builds to the reveal, eases off for reading.
fn rain_amount(g: f32) -> f32 {
    let peak = KANJI_AT + STAMP;
    let outro = LENGTHS[..5].iter().sum::<f32>();
    if g < KANJI_AT {
        0.45
    } else if g < peak {
        0.45 + 0.55 * (g - KANJI_AT) / STAMP
    } else if g < peak + 1.5 {
        1.0 - 0.45 * (g - peak) / 1.5
    } else if g < outro {
        0.55
    } else {
        (0.55 - 0.35 * (g - outro) / 2.0).max(0.2)
    }
}

impl Video for KotoshiVideo {
    const FPS: usize = 30;
    const WIDTH: usize = WIDTH;
    const HEIGHT: usize = HEIGHT;
    const BACKGROUND_COLOR: Color = Color::BLACK;

    fn duration(&self) -> Duration<'_> {
        Duration::Auto
    }

    fn audio(&self) -> AudioMap<'_> {
        let total: f32 = LENGTHS.iter().sum();
        AudioMap::from([
            AudioTrack::new("pad.wav", Second(0.0)..Second(total)).gain_db(-5.0).fade_out(2.5).duck_under_voice(),
            AudioTrack::new("rain.wav", Second(0.0)..Second(total)).gain_db(-13.0).fade_out(2.5),
        ])
    }

    fn define_scenes(&self) -> Scenes<'_> {
        Scenes::from(self.shots.iter().map(|s| s as &dyn Scene).collect::<Vec<_>>())
    }

    fn render_frame<'a>(&'a self, frame: Frame, ctx: &FFramesContext<'a, '_>) -> Svgr<'a> {
        let g = frame.seconds();
        let amount = rain_amount(g);
        let visible = (self.rain.len() as f32 * amount) as usize;
        let drops: Vec<Svgr> = self.rain[..visible]
            .iter()
            .map(|&Drop(x0, phase, speed, len, alpha)| {
                let y = (phase + g * speed) % (H + 400.0) - 200.0;
                let x = x0 + y * 0.18;
                fframes::svgr!(<line x1={x} y1={y} x2={x - len * 0.18} y2={y - len} stroke={BLUE} stroke-opacity={alpha * (0.5 + amount * 0.5)} stroke-width="2.5" stroke-linecap="round" />)
            })
            .collect();
        // One lightning flash when the seal stamps.
        let flash_at = KANJI_AT + STAMP;
        let flash = if g >= flash_at && g < flash_at + 0.4 { 0.22 * (1.0 - (g - flash_at) / 0.4) } else { 0.0 };
        fframes::svgr!(
            <svg xmlns="http://www.w3.org/2000/svg" viewBox={format!("0 0 {WIDTH} {HEIGHT}")} width={WIDTH} height={HEIGHT}>
                <defs>
                    <linearGradient id="sky" x1="0" y1="0" x2="0.2" y2="1">
                        <stop offset="0" stop-color={BG_TOP} />
                        <stop offset="1" stop-color={BG_BOTTOM} />
                    </linearGradient>
                    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
                        <stop offset="0" stop-color="#3A5A86" stop-opacity="0.55" />
                        <stop offset="1" stop-color="#3A5A86" stop-opacity="0" />
                    </radialGradient>
                </defs>
                <rect width={W} height={H} fill="url(#sky)" />
                <circle cx={CX} cy={BOX_Y + BOX / 2.0} r="700" fill="url(#glow)" />
                {drops}
                {ctx.render_scenes(&frame)}
                <rect width={W} height={H} fill="#DCE8FF" opacity={flash} />
            </svg>
        )
    }
}
