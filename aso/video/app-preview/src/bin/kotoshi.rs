//! Kanji of the year 2026 TikTok short (src/kotoshi.rs).
//! Run `sh kotoshi-audio.sh` once, then `cargo run --release --bin kotoshi -- <command>`.
use app_preview::AppPreviewMedia;
use app_preview::kotoshi::{HEIGHT, KotoshiVideo, WIDTH};
use fframes::{CombinedMediaProvider, EncoderOptions, MediaDirectory, MediaProvider, RenderOptions, StaticMediaProvider, cli};
use fframes_skia_renderer::{SkiaFFramesRenderer, SkiaPipelineConcurrencyPolicy, SkiaPipelineConfig, metal::SkiaMetalCtx};
use std::path::PathBuf;
use std::process::ExitCode;

fn main() -> ExitCode {
    let fonts_and_icon = AppPreviewMedia::prepare().expect("media");
    let audio_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("kotoshi-audio");
    let audio = match MediaDirectory::read_folder(&audio_dir) {
        Ok(dir) => dir,
        Err(err) => {
            eprintln!("No audio at {} ({err}); run kotoshi-audio.sh first", audio_dir.display());
            return ExitCode::FAILURE;
        }
    };
    let audio = audio.process_media_source().expect("audio");
    let media = CombinedMediaProvider::from([&fonts_and_icon as &dyn MediaProvider, &audio as &dyn MediaProvider]);

    let video = KotoshiVideo::default();
    let gpu = SkiaMetalCtx::new(WIDTH, HEIGHT).expect("GPU context");
    cli::new(
        &video,
        RenderOptions {
            media: Some(&media),
            // Kyoko and the synth bed are quiet; lift the mix to about -14 LUFS (checked with `audio analyze`).
            audio_mix: fframes::AudioMixOptions { master_gain_db: 10.0, ..Default::default() },
            video_encoder_options: EncoderOptions {
                preferred_encoder: Some("libx264"),
                codec_params: Some(&[("crf", "18"), ("preset", "medium")]),
                ..Default::default()
            },
            ..Default::default()
        },
    )
    // Two GPU contexts: fast enough, leaves the machine usable.
    .backend(
        SkiaFFramesRenderer::new_metal(&gpu, SkiaPipelineConfig { concurrency_policy: SkiaPipelineConcurrencyPolicy::Concurrency(2), ..Default::default() })
            .expect("skia renderer"),
    )
    .preview(fframes_native_player::cli_preview)
    .default_output("kotoshi.mp4")
    .run()
}
