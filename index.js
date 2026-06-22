const express = require('express');
const { Pool } = require('pg');
const app = express();
const PORT = 3000;

app.use(express.json());

const db = new Pool({
    user: 'postgres',
    host: 'localhost',
    database: 'utem_work_order',
    password: 'lol22121987',
    port: 5432,
});

db.connect((err) => {
    if (err) console.error('Error de conexión a la BD:', err.stack);
    else console.log('Conectado exitosamente a la base de datos PostgreSQL.');
});

app.get('/work-order-system/get-services', async (req, res) => {
    const idProvision = req.query['id-provision'];
    const idService = req.query['id-service'];
    try {
        let queryStr = `SELECT s.id_service, s.service_name, p.id_provision, p.provision_name 
            FROM servicios s JOIN prestaciones p ON s.id_provision = p.id_provision`;
        const params = [];
        if (idService) { queryStr += ` WHERE s.id_service = $1`; params.push(idService); }
        else if (idProvision) { queryStr += ` WHERE s.id_provision = $1`; params.push(idProvision); }
        const dbResult = await db.query(queryStr, params);
        if (dbResult.rows.length === 0) {
            return res.status(404).json({ status: "error", code: 404, message: "Recurso no encontrado", data: { observation: "No hay servicios vigentes en el sistema" } });
        }
        const serviceList = dbResult.rows.map(row => ({
            idService: row.id_service, serviceName: row.service_name,
            provisionList: [{ idProvision: row.id_provision, provisionName: row.provision_name }]
        }));
        res.status(200).json({ status: "success", code: "200", message: "Solicitud procesada correctamente", data: { serviceList } });
    } catch (error) {
        res.status(500).json({ status: "error", message: "Error interno del servidor" });
    }
});

app.get('/work-order-system/get-equipment', async (req, res) => {
    const idProvision = req.query['id-provision'];
    const idEquipment = req.query['id-equipment'];
    try {
        let queryStr = `SELECT e.id_equipment, e.equipment_name, p.id_provision, p.provision_name 
            FROM equipos e JOIN prestaciones p ON e.id_provision = p.id_provision`;
        const params = [];
        if (idEquipment) { queryStr += ` WHERE e.id_equipment = $1`; params.push(idEquipment); }
        else if (idProvision) { queryStr += ` WHERE e.id_provision = $1`; params.push(idProvision); }
        const dbResult = await db.query(queryStr, params);
        if (dbResult.rows.length === 0) {
            return res.status(404).json({ status: "error", code: 404, message: "Recurso no encontrado", data: { observation: "No hay equipos vigentes en el sistema" } });
        }
        const equipmentList = dbResult.rows.map(row => ({
            idEquipment: row.id_equipment, equipmentName: row.equipment_name,
            provisionList: [{ idProvision: row.id_provision, provisionName: row.provision_name }]
        }));
        res.status(200).json({ status: "success", code: 200, message: "Solicitud procesada correctamente", data: { equipmentList } });
    } catch (error) {
        res.status(500).json({ status: "error", message: "Error interno del servidor" });
    }
});

async function validarPrestacionesExisten(provisionList) {
    const result = await db.query(`SELECT id_provision FROM prestaciones WHERE id_provision = ANY($1)`, [provisionList]);
    return result.rows.length === provisionList.length;
}

async function validarServiciosYEquiposPertenecenAlPlan(serviceList, equipmentList, provisionList) {
    if (serviceList.length > 0) {
        const servResult = await db.query(`SELECT id_provision FROM servicios WHERE id_service = ANY($1)`, [serviceList]);
        const serviciosValidos = servResult.rows.every(row => provisionList.includes(row.id_provision));
        if (!serviciosValidos) return false;
    }
    if (equipmentList.length > 0) {
        const equipResult = await db.query(`SELECT id_provision FROM equipos WHERE id_equipment = ANY($1)`, [equipmentList]);
        const equiposValidos = equipResult.rows.every(row => provisionList.includes(row.id_provision));
        if (!equiposValidos) return false;
    }
    return true;
}

async function registrarOfertaEnBD(offerName, provisionList, serviceList, equipmentList) {
    const offerInsert = await db.query(
        `INSERT INTO ofertas (offer_name) VALUES ($1) RETURNING id_offer, offer_name`,
        [offerName]
    );
    const newOffer = offerInsert.rows[0];
    for (const idProv of provisionList) {
        await db.query(`INSERT INTO oferta_prestaciones (id_offer, id_provision) VALUES ($1, $2)`, [newOffer.id_offer, idProv]);
    }
    for (const idServ of serviceList) {
        await db.query(`INSERT INTO oferta_servicios (id_offer, id_service) VALUES ($1, $2)`, [newOffer.id_offer, idServ]);
    }
    for (const idEquip of equipmentList) {
        await db.query(`INSERT INTO oferta_equipos (id_offer, id_equipment) VALUES ($1, $2)`, [newOffer.id_offer, idEquip]);
    }
    return newOffer;
}

app.post('/work-order-system/create-offer', async (req, res) => {
    const { offerName, provisionList, serviceList, equipmentList } = req.body;
    try {
        const prestacionesValidas = await validarPrestacionesExisten(provisionList);
        if (!prestacionesValidas) {
            return res.status(404).json({ status: "error", code: 404, message: "Recurso no encontrado", data: { observation: "Error: Una o más prestaciones especificadas no existen en el sistema." } });
        }
        const consistenciaValida = await validarServiciosYEquiposPertenecenAlPlan(serviceList, equipmentList, provisionList);
        if (!consistenciaValida) {
            return res.status(404).json({ status: "error", code: 404, message: "Recurso no encontrado", data: { observation: "Error: Los servicios o equipos no corresponden a las prestaciones del plan." } });
        }
        const ofertaCreada = await registrarOfertaEnBD(offerName, provisionList, serviceList, equipmentList);
        res.status(200).json({ status: "success", code: "200", message: "Solicitud procesada correctamente", data: { idOffer: ofertaCreada.id_offer.toString(), offerName: ofertaCreada.offer_name } });
    } catch (error) {
        res.status(500).json({ status: "error", message: "Error interno en la inserción" });
    }
});

app.listen(PORT, () => {
    console.log(`Sistema activo en el puerto ${PORT}`);
});