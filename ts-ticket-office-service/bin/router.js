var express = require('express');
var router = express.Router();
var crypto = require('crypto');
var fs = require('fs');
var path = require('path');
var db = require('./db');

function requireJwt(req, res, next) {
    var auth = req.headers['authorization'] || '';
    if (!auth.startsWith('Bearer ')) {
        return res.status(401).json({ ok: false, error: 'Missing Authorization header' });
    }
    var token = auth.slice(7).trim();
    var secret = process.env.JWT_SECRET || '';
    if (!secret) {
        return res.status(500).json({ ok: false, error: 'JWT configuration missing' });
    }
    var parts = token.split('.');
    if (parts.length !== 3) {
        return res.status(401).json({ ok: false, error: 'Invalid token' });
    }
    try {
        var header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
        if (header.alg !== 'HS256') {
            return res.status(401).json({ ok: false, error: 'Unsupported algorithm' });
        }
        var expectedSig = crypto.createHmac('sha256', secret).update(parts[0] + '.' + parts[1]).digest();
        var actualSig = Buffer.from(parts[2], 'base64url');
        if (expectedSig.length !== actualSig.length || !crypto.timingSafeEqual(expectedSig, actualSig)) {
            return res.status(401).json({ ok: false, error: 'Invalid signature' });
        }
        var claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
        if (claims.exp && Math.floor(Date.now() / 1000) >= claims.exp) {
            return res.status(401).json({ ok: false, error: 'Token expired' });
        }
        req.user = claims;
        return next();
    } catch (e) {
        return res.status(401).json({ ok: false, error: 'Invalid token' });
    }
}

router.get('/', function (req, res) {
    res.send("welcome to ts-ticket-office-service");
});

router.get('/getRegionList', function (req, res, next) {
    fs.readFile(path.join(__dirname, "./region.json"), 'utf8', function (err, data) {
        if (err) return next(err);
        res.json(JSON.parse(data));
    });
});

router.get('/getAll', function (req, res, next) {
    db.getAll(function (err, result) {
        if (err) return next(err);
        res.json(result);
    });
});

router.post('/getSpecificOffices', function (req, res, next) {
    db.getSpecificOffices(req.body.province, req.body.city, req.body.region, function (err, result) {
        if (err) return next(err);
        res.json([{ offices: result.map(function (r) {
            return {
                officeName: r.name,
                address: r.address,
                workTime: r.workTime,
                windowNum: r.windowNum
            };
        })}]);
    });
});

router.post('/addOffice', requireJwt, function (req, res, next) {
    db.addOffice(req.body.province, req.body.city, req.body.region, req.body.office, function (err, result) {
        if (err) return next(err);
        res.json(result);
    });
});

router.post('/deleteOffice', requireJwt, function (req, res, next) {
    db.deleteOffice(req.body.province, req.body.city, req.body.region, req.body.officeName, function (err, result) {
        if (err) return next(err);
        res.json(result);
    });
});

router.post('/updateOffice', requireJwt, function (req, res, next) {
    db.updateOffice(req.body.province, req.body.city, req.body.region, req.body.oldOfficeName, req.body.newOffice, function (err, result) {
        if (err) return next(err);
        res.json(result);
    });
});

module.exports = router;
