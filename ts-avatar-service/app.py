import base64
import json
import logging
import os

import cv2
import jwt
import numpy as np
from flask import Flask, jsonify, request

from face_detect import check

app = Flask(__name__)
logger = logging.getLogger(__name__)


def verify_jwt():
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        return jsonify({"msg": "Missing or invalid Authorization header"}), 401
    token = auth[7:].strip()
    secret = os.getenv("JWT_SECRET", "")
    if not secret:
        return jsonify({"msg": "JWT configuration missing"}), 500
    try:
        jwt.decode(token, secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        return jsonify({"msg": "Invalid or expired token"}), 401
    return None


@app.route("/api/v1/avatar", methods=["POST"])
def hello():
    auth_err = verify_jwt()
    if auth_err is not None:
        return auth_err

    data = request.get_json(silent=True)
    if not data:
        try:
            data = json.loads(request.get_data().decode("utf-8"))
        except (json.JSONDecodeError, UnicodeDecodeError, ValueError):
            return jsonify({"msg": "invalid json body"}), 400

    image_b64 = data.get("img") if isinstance(data, dict) else None
    if not image_b64:
        return jsonify({"msg": "need img in request body"}), 400

    try:
        image_decode = base64.b64decode(image_b64)
        nparr = np.frombuffer(image_decode, np.uint8)
        image = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        if image is None:
            return jsonify({"msg": "invalid image data"}), 400
        result = check(image)
    except (cv2.error, ValueError, TypeError, OSError):
        logger.exception("Avatar processing failed")
        return jsonify({"msg": "failed to process image"}), 500

    if isinstance(result, dict) and result.get("msg") is not None:
        return jsonify(result), 400

    return result, 200


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=17001, debug=False)
