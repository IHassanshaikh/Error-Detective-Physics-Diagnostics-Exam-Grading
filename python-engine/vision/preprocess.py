import os
import math
import cv2
import numpy as np
from PIL import Image


def preprocess_image(input_path: str, output_path: str) -> dict:
    """
    Preprocess a handwritten physics solution image:
    1. Load and validate image
    2. Convert to grayscale & estimate skew angle
    3. Rotate/deskew if skew > 0.5 degrees
    4. Apply CLAHE contrast enhancement and light denoising
    5. Save processed image to output_path
    """
    if not os.path.exists(input_path):
        raise FileNotFoundError(f"Input image not found: {input_path}")

    img = cv2.imread(input_path)
    if img is None:
        # Fallback via Pillow for edge formats
        pil_img = Image.open(input_path).convert("RGB")
        img = cv2.cvtColor(np.array(pil_img), cv2.COLOR_RGB2BGR)

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

    # Estimate skew angle using minimum-area bounding rect of foreground pixels
    thresh = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)[1]
    coords = np.column_stack(np.where(thresh > 0))
    angle = 0.0
    if len(coords) > 50:
        rect = cv2.minAreaRect(coords)
        raw_angle = rect[-1]
        if raw_angle < -45:
            angle = -(90 + raw_angle)
        else:
            angle = -raw_angle
        # Clamp unrealistic skew angles
        if abs(angle) > 15.0:
            angle = 0.0

    h, w = img.shape[:2]
    if abs(angle) > 0.5:
        center = (w // 2, h // 2)
        rot_matrix = cv2.getRotationMatrix2D(center, angle, 1.0)
        img = cv2.warpAffine(
            img, rot_matrix, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE
        )
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

    # Light denoising + CLAHE contrast enhancement
    denoised = cv2.fastNlMeansDenoising(gray, h=8, templateWindowSize=7, searchWindowSize=21)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    enhanced = clahe.apply(denoised)

    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    cv2.imwrite(output_path, enhanced)

    return {
        "processed_path": output_path,
        "width": int(w),
        "height": int(h),
        "deskew_angle": round(float(angle), 2),
        "contrast_enhanced": True,
    }
