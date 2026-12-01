const express = require('express');
const router = express.Router();
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const db = require('./db');

function requireJwt(req, res, next) {
    const auth = req.headers.authorization || '';
    if (!auth.startsWith('Bearer ')) {
        return res.status(401).json({ ok: false, error: 'Missing Authorization header' });
    }
    const token = auth.slice(7).trim();
    const secret = process.env.JWT_SECRET || '';
    if (!secret) {
        return res.status(500).json({ ok: false, error: 'JWT configuration missing' });
    }
    const parts = token.split('.');
    if (parts.length !== 3) {
        return res.status(401).json({ ok: false, error: 'Invalid token' });
    }
    try {
        const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
        if (header.alg !== 'HS256') {
            return res.status(401).json({ ok: false, error: 'Unsupported algorithm' });
        }
        const expectedSig = crypto.createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest();
        const actualSig = Buffer.from(parts[2], 'base64url');
        if (expectedSig.length !== actualSig.length || !crypto.timingSafeEqual(expectedSig, actualSig)) {
            return res.status(401).json({ ok: false, error: 'Invalid signature' });
        }
        const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
        if (claims.exp && Math.floor(Date.now() / 1000) >= claims.exp) {
            return res.status(401).json({ ok: false, error: 'Token expired' });
        }
        req.user = claims;
        return next();
    } catch (_e) {
        return res.status(401).json({ ok: false, error: 'Invalid token' });
    }
}

router.get('/', (_req, res) => {
    res.send("welcome to ts-ticket-office-service");
});

router.get('/getRegionList', (_req, res, next) => {
    fs.readFile(path.join(__dirname, "./region.json"), 'utf8', (err, data) => {
        if (err) return next(err);
        res.json(JSON.parse(data));
    });
});

router.get('/getAll', (_req, res, next) => {
    db.getAll((err, result) => {
        if (err) return next(err);
        res.json(result);
    });
});

router.post('/getSpecificOffices', (req, res, next) => {
    db.getSpecificOffices(req.body.province, req.body.city, req.body.region, (err, result) => {
        if (err) return next(err);
        res.json([{
            offices: result.map((r) => ({
                officeName: r.name,
                address: r.address,
                workTime: r.workTime,
                windowNum: r.windowNum
            }))
        }]);
    });
});

router.post('/addOffice', requireJwt, (req, res, next) => {
    db.addOffice(req.body.province, req.body.city, req.body.region, req.body.office, (err, result) => {
        if (err) return next(err);
        res.json(result);
    });
});

router.post('/deleteOffice', requireJwt, (req, res, next) => {
    db.deleteOffice(req.body.province, req.body.city, req.body.region, req.body.officeName, (err, result) => {
        if (err) return next(err);
        res.json(result);
    });
});

router.post('/updateOffice', requireJwt, (req, res, next) => {
    db.updateOffice(req.body.province, req.body.city, req.body.region, req.body.oldOfficeName, req.body.newOffice, (err, result) => {
        if (err) return next(err);
        res.json(result);
    });
});

module.exports = router;
