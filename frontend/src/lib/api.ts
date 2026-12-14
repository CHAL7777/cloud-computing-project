// Typed client for the EduStream API.

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");

export type Role = "STUDENT" | "INSTRUCTOR";

export interface User {
  userId: string;
  fullName: string;
  email: string;
  role: Role;
  createdAt: string;
}

export interface Session {
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  user: User;
  /** Only with Amazon Cognito: lets the app renew the access token without a password. */
  refreshToken?: string;
}

export interface RegisterResult extends User {
  /** True with Amazon Cognito: a 6-digit code was e-mailed and must be confirmed first. */
  confirmationRequired: boolean;
  codeDeliveryDestination?: string | null;
}

export interface Course {
  courseId: string;
  instructorId: string;
  instructorName: string;
  title: string;
  description: string;
  priceETB: number;
  status: "DRAFT" | "PUBLISHED";
  lessonCount: number;
  createdAt: string;
  enrolled?: boolean;
}

export type LessonStatus = "PENDING_UPLOAD" | "UPLOADED" | "PROCESSING" | "READY" | "FAILED";

export interface Lesson {
  courseId: string;
  lessonId: string;
  title: string;
  kind: "VIDEO" | "DOCUMENT";
  position: number;
  status: LessonStatus;
  durationSeconds?: number;
  video360Bytes?: number;
  audioBytes?: number;
  documentBytes?: number;
  sourceBytes?: number;
  hasVideo?: boolean;
  hasAudio?: boolean;
  hasDocument?: boolean;
  video360Key?: string;
  audioKey?: string;
  documentKey?: string;
  errorMessage?: string;
  processingMs?: number;
}

export interface UploadGrant {
  url: string;
  fields: Record<string, string>;
  maxBytes: number;
  expiresAt: string;
}

export interface MediaLink {
  url: string;
  expiresAt: string;
  mode: "video" | "audio" | "document";
  contentType: string;
  sizeBytes?: number;
}

export interface Enrollment {
  userId: string;
  courseId: string;
  courseTitle: string;
  paymentGateway: string;
  accessStatus: string;
  enrolledAt: string;
}

export interface Payment {
  txRef: string;
  courseId: string;
  courseTitle?: string;
  amount: number;
  currency: string;
  status: "PENDING" | "SUCCESS" | "FAILED";
  checkoutUrl?: string;
  failureReason?: string;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH";
  body?: unknown;
  token?: string | null;
  signal?: AbortSignal;
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new ApiError(0, "network_error", "Cannot reach the server. Check your connection and try again.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = data?.error;
    throw new ApiError(response.status, detail?.code ?? "error", detail?.message ?? `Request failed (${response.status})`);
  }
  return data as T;
}

/** Upload a file straight to S3 with a pre-signed POST. XHR (not fetch) gives upload progress. */
export function uploadToStorage(grant: UploadGrant, file: File, onProgress: (fraction: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    for (const [key, value] of Object.entries(grant.fields)) form.append(key, value);
    form.append("file", file); // S3 requires the file to be the last field
    const xhr = new XMLHttpRequest();
    xhr.open("POST", grant.url);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new ApiError(xhr.status, "upload_failed", `Storage rejected the upload (${xhr.status})`));
    xhr.onerror = () => reject(new ApiError(0, "network_error", "Upload interrupted. Check your connection."));
    xhr.send(form);
  });
}
