import base64

import cv2
import dlib

detector = dlib.get_frontal_face_detector()


def check(img):
    faces = detector(img, 1)
    if len(faces) < 1:
        return {"msg": "no human face found"}

    h_img, w_img = img.shape[:2]
    d = faces[0]
    top = max(0, d.top())
    bottom = min(h_img, d.bottom())
    left = max(0, d.left())
    right = min(w_img, d.right())

    if bottom <= top or right <= left:
        return {"msg": "no human face found"}

    face_crop = img[top:bottom, left:right]
    ok, buf = cv2.imencode(".jpg", face_crop)
    if not ok:
        return {"msg": "failed to encode face image"}
    return base64.b64encode(buf.tobytes())
