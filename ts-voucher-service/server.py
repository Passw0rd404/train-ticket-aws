#coding:utf-8
import json
import os
import urllib.request

import jwt
import pymysql
import tornado.ioloop
import tornado.web

from feature_flag_service import FeatureFlagService

mysql_config = {}
feature_flag_service = FeatureFlagService()


def verify_jwt_header(handler):
    auth = handler.request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        handler.set_status(401)
        handler.write(json.dumps({"msg": "Missing or invalid Authorization header"}))
        return None
    token = auth[7:].strip()
    secret = os.getenv("JWT_SECRET", "")
    if not secret:
        handler.set_status(500)
        handler.write(json.dumps({"msg": "JWT configuration missing"}))
        return None
    try:
        jwt.decode(token, secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        handler.set_status(401)
        handler.write(json.dumps({"msg": "Invalid or expired token"}))
        return None
    return auth


class GetVoucherHandler(tornado.web.RequestHandler):

    def post(self, *args, **kwargs):
        auth_header = verify_jwt_header(self)
        if not auth_header:
            return

        data = json.loads(self.request.body)
        orderId = data["orderId"]
        order_type = data["type"]

        queryVoucher = self.fetchVoucherByOrderId(orderId)

        if queryVoucher is None:
            orderResult = self.queryOrderByIdAndType(orderId, order_type, auth_header)
            order = orderResult["data"]

            global mysql_config
            conn = pymysql.connect(**mysql_config)
            cur = conn.cursor()
            sql = (
                "INSERT INTO voucher "
                "(order_id,travelDate,travelTime,contactName,trainNumber,seatClass,seatNumber,startStation,destStation,price)"
                "VALUES(%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)"
            )
            try:
                cur.execute(
                    sql,
                    (
                        order["id"],
                        order["travelDate"],
                        order["travelTime"],
                        order["contactsName"],
                        order["trainNumber"],
                        order["seatClass"],
                        order["seatNumber"],
                        order["from"],
                        order["to"],
                        order["price"],
                    ),
                )
                conn.commit()
            finally:
                conn.close()
            self.write(self.fetchVoucherByOrderId(orderId))
        else:
            self.write(queryVoucher)

    def queryOrderByIdAndType(self, orderId, order_type, auth_header):
        order_type = int(order_type)
        order_url = os.getenv("ORDER_SERVICE_URL") or "http://ts-order-service.tt-mysql.svc.cluster.local:12031"
        order_other_url = os.getenv("ORDER_OTHER_SERVICE_URL") or "http://ts-order-other-service.tt-mysql.svc.cluster.local:12032"

        if order_type == 0:
            url = order_other_url + "/api/v1/orderOtherService/orderOther/" + orderId
        else:
            url = order_url + "/api/v1/orderservice/order/" + orderId
        header_dict = {
            "Content-Type": "application/json",
            "Authorization": auth_header,
        }
        req = urllib.request.Request(url=url, headers=header_dict)
        response = urllib.request.urlopen(req, timeout=10)
        return json.loads(response.read())

    def fetchVoucherByOrderId(self, orderId):
        global mysql_config
        sql = "SELECT * FROM voucher where order_id = %s"
        if feature_flag_service.is_enabled("tt-feat-17"):
            sql = "SELECT * FROM (SELECT * FROM voucher where order_id = %s)"
        conn = pymysql.connect(**mysql_config)
        try:
            cur = conn.cursor()
            cur.execute(sql, (orderId,))
            voucher = cur.fetchone()
            conn.commit()
            if cur.rowcount < 1:
                return None
            voucherData = {
                "voucher_id": voucher[0],
                "order_id": voucher[1],
                "travelDate": voucher[2],
                "contactName": voucher[4],
                "train_number": voucher[5],
                "seat_number": voucher[7],
                "start_station": voucher[8],
                "dest_station": voucher[9],
                "price": voucher[10],
            }
            return json.dumps(voucherData)
        finally:
            conn.close()


def make_app():
    return tornado.web.Application([
        (r"/getVoucher", GetVoucherHandler)
    ])


def initDatabase():
    connect = pymysql.connect(**mysql_config)
    cur = connect.cursor()
    sql = """
    CREATE TABLE if not exists voucher (
    voucher_id INT NOT NULL AUTO_INCREMENT,
    order_id VARCHAR(1024) NOT NULL,
    travelDate VARCHAR(1024) NOT NULL,
    travelTime VARCHAR(1024) NOT NULL,
    contactName VARCHAR(1024) NOT NULL,
    trainNumber VARCHAR(1024) NOT NULL,
    seatClass INT NOT NULL,
    seatNumber VARCHAR(1024) NOT NULL,
    startStation VARCHAR(1024) NOT NULL,
    destStation VARCHAR(1024) NOT NULL,
    price FLOAT NOT NULL,
    PRIMARY KEY (voucher_id));"""
    try:
        cur.execute(sql)
        connect.commit()
    finally:
        connect.close()


def initMysqlConfig():
    global mysql_config
    mysql_config = {
        "host": os.getenv("VOUCHER_MYSQL_HOST", "localhost"),
        "port": int(os.getenv("VOUCHER_MYSQL_PORT", "3306")),
        "user": os.getenv("VOUCHER_MYSQL_USER", "tsapp"),
        "password": os.getenv("VOUCHER_MYSQL_PASSWORD", ""),
        "db": os.getenv("VOUCHER_MYSQL_DATABASE", "ts"),
    }


if __name__ == "__main__":
    initMysqlConfig()
    initDatabase()
    app = make_app()
    app.listen(16101)
    tornado.ioloop.IOLoop.current().start()
