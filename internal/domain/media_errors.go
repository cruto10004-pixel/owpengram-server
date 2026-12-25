package domain

import "errors"

// File-part upload and media-related business errors. The rpc layer maps these to the corresponding rpc_error (see internal/rpc/errors.go):
// file parts (part invalid/parts invalid/part too big), upload quota, photos and documents.
var (
	ErrFilePartInvalid     = errors.New("file part invalid")
	ErrFilePartsInvalid    = errors.New("file parts invalid")
	ErrFilePartTooBig      = errors.New("file part too big")
	ErrUploadQuotaExceeded = errors.New("upload quota exceeded")
	// ErrFileTooLarge is returned when a file's total assembled size (sum of
	// all its parts, not any single part) exceeds the configured
	// TELESRV_STORAGE_MAX_UPLOAD_FILE_BYTES ceiling. Distinct from
	// ErrFilePartTooBig, which is a single oversized part.
	ErrFileTooLarge    = errors.New("file too large")
	ErrPhotoInvalid    = errors.New("photo invalid")
	ErrDocumentInvalid = errors.New("document invalid")
	// ErrContentBlocked means the upload content policy rejected the bytes
	// (client-side ciphertext, a fake header, or a blocked indicator). The rpc
	// layer reports it as MEDIA_INVALID.
	ErrContentBlocked = errors.New("content blocked by policy")
)
