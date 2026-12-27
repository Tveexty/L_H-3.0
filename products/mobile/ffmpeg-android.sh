#!/usr/bin/env bash
# Build the LGPL shared libraries and the two PIEs that PackageManager extracts.
set -euo pipefail
root=${LUMA_MOBILE_CACHE:-"$HOME/.cache/luma-android"}
mkdir -p "$root"
cd "$root"
ndk=${ANDROID_NDK_HOME:?Set ANDROID_NDK_HOME to Android NDK r27c or newer}
tools=$ndk/toolchains/llvm/prebuilt/linux-x86_64/bin
if [[ ! -f ffmpeg.tgz ]]; then curl -fsSL https://codeload.github.com/FFmpeg/FFmpeg/tar.gz/refs/tags/n8.0.1 -o ffmpeg.tgz; fi
echo '679aa13a19415d5ddab91e580084e3ab20c963c8240001e5cbb955a97bdd81b1  ffmpeg.tgz' | sha256sum -c -
if [[ ! -e FFmpeg-n8.0.1/configure ]]; then tar -xzf ffmpeg.tgz; fi
for abi in ${LUMA_ABIS:-arm64-v8a x86_64 armeabi-v7a x86}; do
  case $abi in
    arm64-v8a) arch=aarch64; triple=aarch64-linux-android;;
    armeabi-v7a) arch=arm; triple=armv7a-linux-androideabi;;
    x86) arch=x86; triple=i686-linux-android;;
    x86_64) arch=x86_64; triple=x86_64-linux-android;;
    *) exit 2;;
  esac
  flags=()
  if [[ $abi == x86 ]]; then flags+=(--disable-asm); fi
  dir=$root/media/$abi
  if [[ -s "$dir/libffmpeg.so" && -s "$dir/libffprobe.so" ]]; then continue; fi
  mkdir -p "$root/compile-$abi" "$dir"
  cd "$root/compile-$abi"
  "$root/FFmpeg-n8.0.1/configure" "${flags[@]}" --target-os=android --arch="$arch" --enable-cross-compile \
    --cc="$tools/${triple}28-clang" --cxx="$tools/${triple}28-clang++" --cross-prefix="$tools/llvm-" \
    --extra-ldflags=-Wl,-z,max-page-size=16384 --disable-static --enable-shared --enable-pic \
    --disable-network --disable-doc --disable-debug --disable-autodetect --disable-x86asm --disable-everything \
    --enable-ffmpeg --enable-ffprobe --enable-zlib --enable-jni --enable-mediacodec --enable-protocol=file,pipe \
    --enable-muxer=mp4,mov,adts,image2,null --enable-demuxer=mov,matroska,wav,mp3,aac,flac,ogg,gif,image2,png_pipe,jpeg_pipe,webp_pipe,mpegts \
    --enable-parser=aac,ac3,opus,h264,hevc,vp8,vp9,av1,mpegaudio,flac,mpeg4video,mjpeg,png,vorbis \
    --enable-decoder=aac,ac3,eac3,flac,mp3,opus,vorbis,alac,pcm_s16le,pcm_s24le,pcm_s32le,pcm_f32le,h264,hevc,mpeg4,mjpeg,vp8,vp9,av1_mediacodec,png,webp,gif \
    --enable-encoder=h264_mediacodec,hevc_mediacodec,aac,mpeg4,mjpeg,png \
    --enable-filter=scale,format,setsar,setpts,fps,pad,crop,trim,overlay,concat,split,asplit,color,anullsrc,aresample,asetpts,aformat,atrim,apad,adelay,amix,atempo,volume,afade,fade,tpad,loop,hflip,vflip,transpose,rotate,eq,hue,blend,chromakey,colorkey,colorchannelmixer,zoompan,reverse,areverse,acrossfade,xfade,unsharp,vignette,noise,curves,lut3d,pan,acompressor,highpass,lowpass,equalizer,afftdn,showwavespic,geq,alphamerge,gblur,boxblur,copy,null,anull
  make -j"${JOBS:-4}" ffmpeg ffprobe
  cp -L lib*/*.so "$dir/"
  cp ffmpeg "$dir/libffmpeg.so"
  cp ffprobe "$dir/libffprobe.so"
  "$tools/llvm-strip" --strip-unneeded "$dir"/*.so
done
