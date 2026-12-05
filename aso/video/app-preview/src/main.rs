use app_preview::{AppPreviewMedia, AppPreviewVideo, HEIGHT, WIDTH};
use fframes::cli::clap; // the derive below expands to `clap::...`
use fframes::{
    CombinedMediaProvider, EncoderOptions, MediaDirectory, MediaProvider, RenderOptions,
    StaticMediaProvider, cli,
};
use fframes_skia_renderer::{
    SkiaFFramesRenderer, SkiaPipelineConcurrencyPolicy, SkiaPipelineConfig, metal::SkiaMetalCtx,
};
use std::path::PathBuf;
use std::process::ExitCode;

/// Flags of this video next to the standard ones of `fframes::cli` (render, frame, strip,
/// inspect, audio, ...). Run `cargo run --release -- --help`.
#[derive(Debug, clap::Args)]
struct VideoArgs {
    /// Caption language and clip folder (en, vi, ja, es, pt).
    #[arg(long, default_value = "en", global = true)]
    lang: String,
}

fn main() -> ExitCode {
    let args = cli::parse::<VideoArgs>();
    let lang = args.app.lang.clone();
    let fonts_and_icon = AppPreviewMedia::prepare().expect("media");

    // Clips are large, so they're read at runtime from ../rec-prep/<lang>/.
    let clips_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../rec-prep").join(&lang);
    let clips = match MediaDirectory::read_folder(&clips_dir) {
        Ok(dir) => dir,
        Err(err) => {
            eprintln!("No clips at {} ({err}); run ../prep-clips.sh first", clips_dir.display());
            return ExitCode::FAILURE;
        }
    };
    let clips = clips.process_media_source().expect("clips");
    let media = CombinedMediaProvider::from([
        &fonts_and_icon as &dyn MediaProvider,
        &clips as &dyn MediaProvider,
    ]);

    let video = AppPreviewVideo::new(&lang);
    let gpu = SkiaMetalCtx::new(WIDTH, HEIGHT).expect("GPU context");

    cli::new(
        &video,
        RenderOptions {
            media: Some(&media),
            video_encoder_options: EncoderOptions {
                preferred_encoder: Some("libx264"),
                codec_params: Some(&[("crf", "18"), ("preset", "medium")]),
                ..Default::default()
            },
            ..Default::default()
        },
    )
    .args(args)
    // Frame previews (frame, strip, onion, snapshot) render with the same Skia backend.
    .backend(
        SkiaFFramesRenderer::new_metal(
            &gpu,
            SkiaPipelineConfig {
                concurrency_policy: SkiaPipelineConcurrencyPolicy::MaxPerformance,
                ..Default::default()
            },
        )
        .expect("skia renderer"),
    )
    // `preview` opens the real-time GPU player.
    .preview(fframes_native_player::cli_preview)
    .run()
}
