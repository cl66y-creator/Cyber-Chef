"use client";

import type { ProcessedFile } from "../ai/types";

export class UploadError extends Error {
  code: string;
  status: number;

  constructor(message: string, code = "upload_failed", status = 0) {
    super(message);
    this.name = "UploadError";
    this.code = code;
    this.status = status;
  }
}

/** Upload one file with progress events (XHR is used because fetch has no upload progress). */
export function uploadFile(file: File, accessCode: string, onProgress: (percent: number) => void): Promise<ProcessedFile> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/upload", true);
    xhr.timeout = 60_000;
    if (accessCode.trim()) xhr.setRequestHeader("x-access-code", accessCode.trim());

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onerror = () => reject(new UploadError("Could not reach the server. Check your connection and try again.", "network_error"));
    xhr.ontimeout = () => reject(new UploadError("The upload took too long. Try a smaller file.", "timeout"));
    xhr.onabort = () => reject(new UploadError("The upload was cancelled.", "aborted"));
    xhr.onload = () => {
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(xhr.responseText) as unknown;
      } catch {
        parsed = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        const files = (parsed as { files?: ProcessedFile[] } | null)?.files;
        if (files && files[0]) {
          onProgress(100);
          resolve(files[0]);
        } else {
          reject(new UploadError("The server returned an unexpected response.", "bad_response", xhr.status));
        }
        return;
      }
      const apiError = (parsed as { error?: { code?: string; message?: string } } | null)?.error;
      reject(new UploadError(apiError?.message || "The file could not be uploaded. Try again.", apiError?.code || "upload_failed", xhr.status));
    };

    const form = new FormData();
    form.append("files", file, file.name);
    xhr.send(form);
  });
}
