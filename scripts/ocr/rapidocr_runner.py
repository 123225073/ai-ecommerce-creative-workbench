import json
import sys

import cv2
import numpy as np
from rapidocr_onnxruntime import RapidOCR


def load_image(path):
    data = np.fromfile(path, dtype=np.uint8)
    image = cv2.imdecode(data, cv2.IMREAD_COLOR)
    if image is None:
        raise RuntimeError("图片读取失败")
    return image


def main():
    if len(sys.argv) < 2:
        raise RuntimeError("缺少图片路径")

    image = load_image(sys.argv[1])
    height, width = image.shape[:2]
    engine = RapidOCR()
    result, elapse = engine(image)
    rows = []

    for item in result or []:
        box, text, score = item
        xs = [float(point[0]) for point in box]
        ys = [float(point[1]) for point in box]
        rows.append({
            "text": str(text or "").strip(),
            "confidence": float(score or 0),
            "box": {
                "x0": min(xs),
                "y0": min(ys),
                "x1": max(xs),
                "y1": max(ys),
            },
        })

    print(json.dumps({
        "width": width,
        "height": height,
        "rows": rows,
        "elapsed": elapse,
    }, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(json.dumps({"error": str(error)}, ensure_ascii=False), file=sys.stderr)
        sys.exit(2)
