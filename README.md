# lms_hls

HLS + AES-128 encrypted video support for Frappe LMS using a standalone custom app.

This app avoids core edits by using hooks, website assets, a custom field on `Course Lesson`,
and a small key-delivery API for encrypted HLS manifests.

## Features

- Plays plain `.m3u8` lesson videos in LMS lesson pages
- Supports AES-128 encrypted HLS streams
- Validates login and course enrollment before returning decryption keys
- Reuses LMS/Plyr UI so playback looks native
- Ships as a separate Frappe app

## Install

```bash
bench --site site.local install-app lms_hls
bench --site site.local migrate
bench build --app lms_hls
```

## Configure

1. Add an `.m3u8` URL in the `HLS Video URL (.m3u8)` field on a `Course Lesson`.
2. For encrypted streams, create an `HLS Video Key` record with:
   - `Course Lesson`
   - `AES-128 Key (32-char hex)`

The manifest key URI should point to:

```text
/api/method/lms_hls.api.hls_key.get_key?lesson=<LESSON_NAME>
```
