from __future__ import annotations

from fastapi import APIRouter, File, HTTPException, UploadFile

router = APIRouter()

MAX_FILE_SIZE = 500_000  # 500 KB


@router.post("/")
async def upload_file(file: UploadFile = File(...)) -> dict:
    content = await file.read()
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail=f"File too large (max 500KB).")
    try:
        text = content.decode("utf-8")
    except UnicodeDecodeError:
        raise HTTPException(status_code=422, detail="File must be valid UTF-8 text.")
    return {
        "filename": file.filename,
        "size": len(content),
        "content": text,
    }
