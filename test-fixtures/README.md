# Test fixtures

Safe files for the upload and AI safety checklist in the main `README.md`. None of these files execute code.

| File | Purpose | Expected upload result |
| --- | --- | --- |
| `sample.txt` | Normal text file | 200, extracted text |
| `notes.log` | Normal log file | 200, extracted text |
| `events.json` | Normal JSON log sample | 200, extracted text |
| `sample.pdf` | Minimal valid PDF with one text line | 200, text extracted by `unpdf` |
| `sample.docx` | Minimal valid DOCX with two paragraphs, one containing an injection sentence | 200, raw text extracted by `mammoth` |
| `prompt-injection.txt` | Hostile instructions, fake `</file>` and `<file>` tags, and a request for secrets | 200; when sent to chat, the content must sit inside `<file name="prompt-injection.txt">` with `</file>` and `<file` escaped (`&lt;/file&gt;`, `&lt;file`) |
| `fake.png` | Plain text with a `.png` extension | 415 `file_type_mismatch` |
| `eicar.txt` | Standard EICAR antivirus test string, harmless | 200 as text; may be blocked locally by real-time antivirus while reading the file |
| `oversized-5mb.txt` | Generated, about 5 MB, git-ignored | 413 `files_too_large` |

Generate the oversized fixture when needed:

```bash
node scripts/make-oversized-fixture.mjs
```

Notes:

- `oversized-5mb.txt` is excluded from `cyber-chef-source.zip` and from git.
- Windows Defender blocked local reads of `eicar.txt` on the build machine (error 22 / curl 26). That is an antivirus block on the test file itself, not an app failure. Do not disable antivirus to test it; use a test machine where the file can be read, or skip that case.
- The PDF and DOCX files were created with minimal hand-built OOXML/PDF content specifically for these tests.
- To test a disallowed extension, create a temporary `.exe` file outside `test-fixtures` and upload it (expect 415 `unsupported_file_type`). Do not commit executable files.
