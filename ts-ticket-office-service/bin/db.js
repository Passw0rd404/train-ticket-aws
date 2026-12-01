var mysql = require('mysql2');

var pool = mysql.createPool({
    connectionLimit: 10,
    host: process.env.TICKET_OFFICE_MYSQL_HOST,
    port: Number(process.env.TICKET_OFFICE_MYSQL_PORT || 3306),
    user: process.env.TICKET_OFFICE_MYSQL_USER,
    password: process.env.TICKET_OFFICE_MYSQL_PASSWORD,
    database: process.env.TICKET_OFFICE_MYSQL_DATABASE
});

function insertEntry(name, city, province, region, address, workTime, windowNum, callback) {
    var sql = "INSERT INTO office (name, city, province, region, address, workTime, windowNum) VALUES (?, ?, ?, ?, ?, ?, ?)";
    pool.query(sql, [name, city, province, region, address, workTime, Number(windowNum)], function (err, result) {
        if (callback) callback(err, result);
    });
}

exports.initMysql = function (callback) {
    var createSql = "CREATE TABLE IF NOT EXISTS office (name VARCHAR(255), city VARCHAR(255), province VARCHAR(255), region VARCHAR(255), address VARCHAR(255), workTime VARCHAR(32), windowNum INT(10))";
    pool.query(createSql, function (err) {
        if (err) {
            console.error("Failed to initialize office table:", err);
            return callback({ ok: false, err: err });
        }
        pool.query("SELECT COUNT(*) AS cnt FROM office", function (countErr, rows) {
            if (!countErr && rows && rows[0] && rows[0].cnt === 0) {
                insertEntry(
                    'Jinqiao Road ticket sales outlets',
                    'Shanghai',
                    'Shanghai',
                    'Pudong New Area',
                    'Jinqiao Road 1320, Shanghai, Pudong New Area',
                    '08:00-18:00',
                    1,
                    function (insErr) {
                        callback({ ok: !insErr, err: insErr });
                    }
                );
            } else {
                callback({ ok: true });
            }
        });
    });
};

exports.getAll = function (callback) {
    pool.query("SELECT * FROM office", function (err, result) {
        if (err) return callback(err);
        callback(null, result);
    });
};

exports.getSpecificOffices = function (province, city, region, callback) {
    var sql = "SELECT * FROM office WHERE province = ? AND city = ? AND region = ?";
    pool.query(sql, [province, city, region], function (err, result) {
        if (err) return callback(err);
        callback(null, result);
    });
};

exports.addOffice = function (province, city, region, office, callback) {
    if (!office) return callback(new Error("Missing office payload"));
    insertEntry(office.officeName || office.name, city, province, region, office.address, office.workTime, office.windowNum, function (err) {
        if (err) return callback(err);
        callback(null, { ok: true, msg: "insert succeed." });
    });
};

exports.deleteOffice = function (province, city, region, officeName, callback) {
    var sql = "DELETE FROM office WHERE name = ? AND province = ? AND city = ? AND region = ?";
    pool.query(sql, [officeName, province, city, region], function (err, result) {
        if (err) return callback(err);
        callback(null, { ok: true, affectedRows: result.affectedRows });
    });
};

exports.updateOffice = function (province, city, region, oldOfficeName, newOffice, callback) {
    if (!newOffice) return callback(new Error("Missing newOffice payload"));
    var sql = "UPDATE office SET name = ?, address = ?, workTime = ?, windowNum = ? WHERE name = ? AND province = ? AND city = ? AND region = ?";
    var params = [
        newOffice.officeName || newOffice.name,
        newOffice.address,
        newOffice.workTime,
        Number(newOffice.windowNum),
        oldOfficeName,
        province,
        city,
        region
    ];
    pool.query(sql, params, function (err, result) {
        if (err) return callback(err);
        callback(null, { ok: true, affectedRows: result.affectedRows });
    });
};
