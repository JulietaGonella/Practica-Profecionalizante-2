import bcrypt from 'bcrypt';
import { pool } from '../config/db.js';
import { COMMISSIONS } from '../config/commissions.js';

const FECHA_INICIO_DATOS_COMISION = '2026-10-01 14:54:50';

// ========================================== 
// FUNCIONES AUXILIARES Y SERVICIOS DE CREACIÓN
// ==========================================

const crearUsuarioEnTransaccion = async (conn, data, rolNombre, debeCambiarPass = 1) => {
  const { username, email, password } = data;

  if (!username || !email || !password) {
    throw new Error('Username, email y password son obligatorios.');
  }

  if (String(password).length < 8) {
    throw new Error('La contraseña debe tener al menos 8 caracteres.');
  }

  const cleanUsername = String(username).trim();
  const cleanEmail = String(email).trim().toLowerCase();

  const [[duplicado]] = await conn.query(
    `
    SELECT id
    FROM usuarios
    WHERE LOWER(username) = LOWER(?)
       OR LOWER(email) = ?
    `,
    [cleanUsername, cleanEmail]
  );

  if (duplicado) {
    throw new Error('El username o correo electrónico ya está registrado.');
  }

  const [[rol]] = await conn.query(
    `
    SELECT id, nombre
    FROM roles
    WHERE LOWER(nombre) = LOWER(?)
    `,
    [rolNombre]
  );

  if (!rol) {
    throw new Error(`No existe el rol "${rolNombre}".`);
  }

  const passwordHash = await bcrypt.hash(password, 10);

  const [resultado] = await conn.query(
    `
    INSERT INTO usuarios
      (username, email, password_hash, rol_id, debe_cambiar_pass)
    VALUES (?, ?, ?, ?, ?)
    `,
    [cleanUsername, cleanEmail, passwordHash, rol.id, debeCambiarPass ? 1 : 0]
  );

  return {
    id: resultado.insertId,
    username: cleanUsername,
    email: cleanEmail,
    rol_id: rol.id,
    rol: rol.nombre,
    debe_cambiar_pass: Boolean(debeCambiarPass)
  };
};

export const crearAdministradorService = async (data) => {
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const usuario = await crearUsuarioEnTransaccion(
      conn,
      data,
      'administrador'
    );

    await conn.commit();

    return {
      message: 'Administrador creado correctamente.',
      usuario
    };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
};

export const crearLocalCompletoService = async (data) => {
  const {
    username,
    email,
    password,
    nombre,
    direccion,
    latitud,
    longitud
  } = data;

  if (
    !nombre ||
    !direccion ||
    latitud === undefined ||
    longitud === undefined
  ) {
    throw new Error(
      'Nombre, dirección, latitud y longitud son obligatorios.'
    );
  }

  const lat = Number(latitud);
  const lng = Number(longitud);

  if (Number.isNaN(lat) || lat < -90 || lat > 90) {
    throw new Error('La latitud no es válida.');
  }

  if (Number.isNaN(lng) || lng < -180 || lng > 180) {
    throw new Error('La longitud no es válida.');
  }

  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const usuario = await crearUsuarioEnTransaccion(
      conn,
      { username, email, password },
      'administrador local'
    );

    const [localResult] = await conn.query(
      `
      INSERT INTO locales
        (nombre, direccion, latitud, longitud, IDusuario)
      VALUES (?, ?, ?, ?, ?)
      `,
      [
        String(nombre).trim(),
        String(direccion).trim(),
        lat.toFixed(8),
        lng.toFixed(8),
        usuario.id
      ]
    );

    await conn.commit();

    return {
      message: 'Local y usuario creados correctamente.',
      usuario,
      local: {
        id: localResult.insertId,
        nombre,
        direccion,
        latitud: lat,
        longitud: lng,
        IDusuario: usuario.id
      }
    };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
};

// services/admin.service.js
export const crearRepartidorCompletoService = async (data, archivos = {}) => {
  const {
    username,
    email,
    password,
    dni,
    vehiculo
  } = data;

  if (!dni) throw new Error('El DNI es obligatorio.');

  const datosVehiculo = typeof vehiculo === 'string' ? JSON.parse(vehiculo) : vehiculo;

  if (!datosVehiculo?.IDtipo_vehiculo) {
    throw new Error('El tipo de vehículo es obligatorio.');
  }

  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const usuario = await crearUsuarioEnTransaccion(
      conn,
      { username, email, password },
      'repartidor'
    );

    const [repartidorResult] = await conn.query(
      `
      INSERT INTO repartidores
        (IDusuario, dni, validado, disponible)
      VALUES (?, ?, 0, 1)
      `,
      [usuario.id, String(dni).trim()]
    );

    const IDrepartidor = repartidorResult.insertId;

    const cedulaUrl = archivos.cedula?.[0] ? `/uploads/${archivos.cedula[0].filename}` : null;
    const seguroUrl = archivos.seguro?.[0] ? `/uploads/${archivos.seguro[0].filename}` : null;
    const licenciaUrl = archivos.licencia?.[0] ? `/uploads/${archivos.licencia[0].filename}` : null;

    // 👈 Actualización de la consulta SQL insertando las fechas de vencimiento
    const [vehiculoResult] = await conn.query(
      `
      INSERT INTO vehiculos_repartidor
        (IDrepartidor, IDtipo_vehiculo, marca, modelo, anio, patente,
         seguro_vigente, licencia_vigente, bici_propia,
         cedula_url, seguro_url, licencia_url,
         fecha_vencimiento_licencia, fecha_vencimiento_seguro, fecha_vencimiento_cedula,
         activo, estado)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'APROBADO')
      `,
      [
        IDrepartidor,
        datosVehiculo.IDtipo_vehiculo,
        datosVehiculo.marca || null,
        datosVehiculo.modelo || null,
        datosVehiculo.anio || null,
        datosVehiculo.patente || null,
        datosVehiculo.seguro_vigente ? 1 : 0,
        datosVehiculo.licencia_vigente ? 1 : 0,
        datosVehiculo.bici_propia ? 1 : 0,
        cedulaUrl,
        seguroUrl,
        licenciaUrl,
        datosVehiculo.fecha_vencimiento_licencia || null, // 👈
        datosVehiculo.fecha_vencimiento_seguro || null,   // 👈
        datosVehiculo.fecha_vencimiento_cedula || null,   // 👈
      ]
    );

    await conn.query(
      `UPDATE repartidores SET IDvehiculo_activo = ? WHERE id = ?`,
      [vehiculoResult.insertId, IDrepartidor]
    );

    await conn.commit();

    return {
      message: 'Repartidor creado en estado PENDIENTE/INVALIDADO. Vehículo APROBADO correctamente.',
      usuario,
      repartidor: {
        id: IDrepartidor,
        IDusuario: usuario.id,
        dni,
        validado: 0,
        disponible: 1,
        IDvehiculo_activo: vehiculoResult.insertId
      },
      vehiculo: {
        id: vehiculoResult.insertId,
        estado: 'APROBADO',
        cedula_url: cedulaUrl,
        seguro_url: seguroUrl,
        licencia_url: licenciaUrl
      }
    };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
};

// Obtener todos los locales (habilitados y deshabilitados) para el admin
export const getLocalesAdminService = async () => {
  const [locales] = await pool.query(`
    SELECT 
      l.id,
      l.nombre,
      l.direccion,
      l.telefono,
      l.latitud,
      l.longitud,
      l.es_activo,
      l.esta_operativo,
      l.logo_url,
      l.banner_url,
      l.foto_url,
      l.costo_envio_base,
      l.tiempo_preparacion_promedio,
      l.IDusuario,
      u.username AS usuario_admin,
      u.email AS email_admin
    FROM locales l
    LEFT JOIN usuarios u ON l.IDusuario = u.id
    ORDER BY l.id DESC
  `);

  for (const local of locales) {
    // Obtener todos los horarios asociados al local
    const [horarios] = await pool.query(
      `
      SELECT
        id,
        dia_semana,
        hora_apertura,
        hora_cierre,
        es_activo
      FROM horarios_local
      WHERE IDlocal = ?
      `,
      [local.id]
    );

    local.horarios = horarios;
  }

  return locales;
}; 

// ==========================================
// SERVICIOS DE DASHBOARD Y MÉTRICAS
// ==========================================

export const getDashboardMetricsService = async (filtros = {}) => {
  const { fechaInicio, fechaFin, categoria, estado, tipoPago } = filtros;

  const whereClauses = ['o.creado_en >= ?'];
  const params = [FECHA_INICIO_DATOS_COMISION];

  // Filtro por fecha inicial
  if (fechaInicio) {
    whereClauses.push("o.creado_en >= ?");
    params.push(`${fechaInicio} 00:00:00`);
  }

  // Filtro por fecha final
  if (fechaFin) {
    whereClauses.push("o.creado_en <= ?");
    params.push(`${fechaFin} 23:59:59`);
  }

  if (estado && estado !== 'todos') {
    whereClauses.push("e.nombre = ?");
    params.push(estado);
  }

  if (tipoPago && tipoPago !== 'todos') {
    whereClauses.push("mp.nombre = ?");
    params.push(tipoPago);
  }

  if (categoria && categoria !== 'todas') {
    whereClauses.push(`
      EXISTS (
        SELECT 1 
        FROM detalle_orden do_cat
        JOIN productos p_cat ON do_cat.IDproducto = p_cat.id
        LEFT JOIN categorias_productos cp_cat ON p_cat.IDcategoria = cp_cat.id
        WHERE do_cat.IDorden = o.id 
          AND LOWER(cp_cat.nombre) = LOWER(?)
      )
    `);
    params.push(categoria);
  }

  const whereSQL = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
  const categoriaFiltrada = Boolean(categoria && categoria !== 'todas');
  const comisionProductosPorOrdenSQL = `
    (
      SELECT COALESCE(SUM(do_ingreso.comision_plataforma_item), 0)
      FROM detalle_orden do_ingreso
      JOIN productos p_ingreso ON do_ingreso.IDproducto = p_ingreso.id
      ${categoriaFiltrada ? 'JOIN categorias_productos cp_ingreso ON p_ingreso.IDcategoria = cp_ingreso.id' : ''}
      WHERE do_ingreso.IDorden = o.id
      ${categoriaFiltrada ? 'AND LOWER(cp_ingreso.nombre) = LOWER(?)' : ''}
    )
  `;
  const ingresoEnvioPorOrdenSQL = categoriaFiltrada
    ? '0'
    : `(o.costo_envio * ${COMMISSIONS.DELIVERY_MARGIN_PERCENTAGE / 100})`;
  const parametrosKpis = categoriaFiltrada ? [categoria, ...params] : params;

  // 0. Obtener catálogo dinámico de la tabla categorias_productos para el filtro
  const [categoriasList] = await pool.query(`
    SELECT id, nombre 
    FROM categorias_productos 
    ORDER BY nombre ASC
  `);

  // 1. KPIs Principales
  const [[kpis]] = await pool.query(`
    SELECT 
      COUNT(DISTINCT o.id) AS totalPedidos,
      COALESCE(SUM(CASE WHEN o.IDestado = 3 THEN 1 ELSE 0 END), 0) AS entregados,
      COALESCE(SUM(CASE WHEN o.IDestado = 6 THEN 1 ELSE 0 END), 0) AS cancelados,
      COALESCE(SUM(
        CASE
          WHEN o.IDestado = 3 AND o.IDestado_pago = 2
          THEN ${comisionProductosPorOrdenSQL} + ${ingresoEnvioPorOrdenSQL}
          ELSE 0
        END
      ), 0) AS ingresosPlataforma
    FROM ordenes o
    LEFT JOIN estados e ON o.IDestado = e.id
    LEFT JOIN metodos_pago mp ON o.IDmetodo_pago = mp.id
    ${whereSQL}
  `, parametrosKpis);

  // 2. Pedidos por Categoría (únicamente asociadas a categorias_productos)
  const [pedidosPorCategoriaRaw] = await pool.query(`
    SELECT 
      COALESCE(cp.nombre, 'Sin Categoría') AS categoria,
      COALESCE(SUM(do.cantidad), 0) AS cantidad
    FROM detalle_orden do
    JOIN productos p ON do.IDproducto = p.id
    LEFT JOIN categorias_productos cp ON p.IDcategoria = cp.id
    JOIN ordenes o ON do.IDorden = o.id
    LEFT JOIN estados e ON o.IDestado = e.id
    LEFT JOIN metodos_pago mp ON o.IDmetodo_pago = mp.id
    ${whereSQL}
    GROUP BY cp.id, cp.nombre
    ORDER BY cantidad DESC
  `, params);

  // Mapear la cantidad a número explícito para que Recharts renderice las barras correctamente
  const pedidosPorCategoria = pedidosPorCategoriaRaw.map((item) => ({
    categoria: item.categoria,
    cantidad: Number(item.cantidad) || 0
  }));

  // 3. Pedidos por Fecha y Estado
  const [pedidosPorFechaEstado] = await pool.query(`
    SELECT 
      DATE_FORMAT(o.creado_en, '%d %b %Y') AS fecha,
      COALESCE(SUM(CASE WHEN o.IDestado = 3 THEN 1 ELSE 0 END), 0) AS Entregado,
      COALESCE(SUM(CASE WHEN o.IDestado = 6 THEN 1 ELSE 0 END), 0) AS Cancelado
    FROM ordenes o
    LEFT JOIN estados e ON o.IDestado = e.id
    LEFT JOIN metodos_pago mp ON o.IDmetodo_pago = mp.id
    ${whereSQL}
    GROUP BY DATE(o.creado_en), DATE_FORMAT(o.creado_en, '%d %b %Y')
    ORDER BY DATE(o.creado_en) ASC
  `, params);

  // 4. Métodos de Pago
  const [metodosPagoRaw] = await pool.query(`
    SELECT 
      mp.nombre AS name,
      COUNT(DISTINCT o.id) AS cantidad
    FROM ordenes o
    JOIN metodos_pago mp ON o.IDmetodo_pago = mp.id
    LEFT JOIN estados e ON o.IDestado = e.id
    ${whereSQL}
    GROUP BY mp.id, mp.nombre
  `, params);

  const totalOrdenesFiltro = metodosPagoRaw.reduce((sum, item) => sum + Number(item.cantidad), 0);

  const metodosPago = metodosPagoRaw.map((item) => ({
    name: item.name,
    value: totalOrdenesFiltro > 0 
      ? Number(((Number(item.cantidad) * 100) / totalOrdenesFiltro).toFixed(1)) 
      : 0
  }));

  return {
    kpisGeneral: kpis || { totalPedidos: 0, entregados: 0, cancelados: 0, ingresosPlataforma: 0 },
    pedidosPorCategoria,
    pedidosPorFechaEstado,
    metodosPago,
    categorias: categoriasList // 👈 Devuelve las categorías para llenar el selector
  };
};

// admin.service.js

// Helper para formatear objeto Date a 'YYYY-MM-DD'
const formatearFechaSQL = (fecha) => {
  if (!fecha) return null;
  const d = new Date(fecha);
  if (isNaN(d.getTime())) return null;
  return d.toISOString().split('T')[0];
};

export const evaluarEstadoDocumentación = (vehiculo) => {
  // Ajustamos la comparación a la medianoche de hoy
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);

  const fechaLicencia = vehiculo.fecha_vencimiento_licencia ? new Date(vehiculo.fecha_vencimiento_licencia) : null;
  const fechaSeguro = vehiculo.fecha_vencimiento_seguro ? new Date(vehiculo.fecha_vencimiento_seguro) : null;
  const fechaCedula = vehiculo.fecha_vencimiento_cedula ? new Date(vehiculo.fecha_vencimiento_cedula) : null;

  const licenciaVencida = fechaLicencia ? fechaLicencia < hoy : false;
  const seguroVencido = fechaSeguro ? fechaSeguro < hoy : false;
  const cedulaVencida = fechaCedula ? fechaCedula < hoy : false;

  const tieneDocumentosVencidos = licenciaVencida || seguroVencido || cedulaVencida;

  return {
    fecha_vencimiento_licencia: formatearFechaSQL(vehiculo.fecha_vencimiento_licencia),
    fecha_vencimiento_seguro: formatearFechaSQL(vehiculo.fecha_vencimiento_seguro),
    fecha_vencimiento_cedula: formatearFechaSQL(vehiculo.fecha_vencimiento_cedula),
    licenciaVencida,
    seguroVencido,
    cedulaVencida,
    documentacionValida: !tieneDocumentosVencidos
  };
};

export const actualizarVencimientosVehiculoService = async (vehiculoId, datos) => {
  const { fecha_vencimiento_licencia, fecha_vencimiento_seguro, fecha_vencimiento_cedula } = datos;

  await pool.query(
    `UPDATE vehiculos_repartidor 
     SET fecha_vencimiento_licencia = ?, 
         fecha_vencimiento_seguro = ?, 
         fecha_vencimiento_cedula = ? 
     WHERE id = ?`,
    [
      fecha_vencimiento_licencia || null,
      fecha_vencimiento_seguro || null,
      fecha_vencimiento_cedula || null,
      vehiculoId
    ]
  );

  return { message: 'Fechas de vencimiento actualizadas correctamente.' };
};

// Obtener alertas de documentación vencida o a vencer hoy
export const getAlertasDocumentacionVencidaService = async () => {
  const query = `
    SELECT 
      r.id AS repartidor_id,
      u.username,
      u.nombre,
      u.apellido,
      u.email,
      v.id AS vehiculo_id,
      tv.nombre AS tipo_vehiculo,
      v.patente,
      
      -- Verificación de Licencia
      CASE 
        WHEN v.fecha_vencimiento_licencia IS NOT NULL AND v.fecha_vencimiento_licencia <= CURDATE() 
        THEN v.fecha_vencimiento_licencia 
        ELSE NULL 
      END AS licencia_vencida_fecha,
      
      -- Verificación de Seguro
      CASE 
        WHEN v.fecha_vencimiento_seguro IS NOT NULL AND v.fecha_vencimiento_seguro <= CURDATE() 
        THEN v.fecha_vencimiento_seguro 
        ELSE NULL 
      END AS seguro_vencido_fecha,
      
      -- Verificación de Cédula
      CASE 
        WHEN v.fecha_vencimiento_cedula IS NOT NULL AND v.fecha_vencimiento_cedula <= CURDATE() 
        THEN v.fecha_vencimiento_cedula 
        ELSE NULL 
      END AS cedula_vencida_fecha

    FROM vehiculos_repartidor v
    JOIN repartidores r ON v.IDrepartidor = r.id
    JOIN usuarios u ON r.IDusuario = u.id
    JOIN tipos_vehiculo tv ON v.IDtipo_vehiculo = tv.id
    WHERE v.estado IN ('APROBADO', 'PENDIENTE_DOCUMENTACION')
      AND (
        (v.fecha_vencimiento_licencia IS NOT NULL AND v.fecha_vencimiento_licencia <= CURDATE())
        OR (v.fecha_vencimiento_seguro IS NOT NULL AND v.fecha_vencimiento_seguro <= CURDATE())
        OR (v.fecha_vencimiento_cedula IS NOT NULL AND v.fecha_vencimiento_cedula <= CURDATE())
      );
  `;

  const [rows] = await pool.query(query);

  const alertas = [];

  rows.forEach((row) => {
    const repartidorNombre = [row.nombre, row.apellido].filter(Boolean).join(' ') || row.username;

    const agregarAlerta = (documento, fecha) => {
      if (!fecha) return;
      
      const hoy = new Date().toISOString().split('T')[0];
      const fechaDoc = new Date(fecha).toISOString().split('T')[0];
      const estado = fechaDoc === hoy ? 'VENCE_HOY' : 'VENCIDO';

      alertas.push({
        repartidor_id: row.repartidor_id,
        repartidor: repartidorNombre,
        email: row.email,
        vehiculo: `${row.tipo_vehiculo} ${row.patente ? `(${row.patente})` : ''}`,
        documento,
        fecha_vencimiento: fechaDoc,
        estado
      });
    };

    agregarAlerta('Licencia de Conducir', row.licencia_vencida_fecha);
    agregarAlerta('Seguro Obligatorio', row.seguro_vencido_fecha);
    agregarAlerta('Cédula', row.cedula_vencida_fecha);
  });

  return alertas;
};

// ==========================================
// SERVICIOS DE GESTIÓN DE BAJAS DE VEHÍCULOS (ADMIN)
// ==========================================

// Listar vehículos con solicitud de baja pendiente
export const getVehiculosPendientesBajaService = async () => {
  const [rows] = await pool.query(`
    SELECT 
      v.id AS IDvehiculo,
      v.IDrepartidor,
      v.marca,
      v.modelo,
      v.patente,
      v.estado,
      tv.nombre AS tipo_vehiculo,
      r.IDusuario,
      u.username,
      u.nombre,
      u.apellido,
      u.email
    FROM vehiculos_repartidor v
    JOIN repartidores r ON v.IDrepartidor = r.id
    JOIN usuarios u ON r.IDusuario = u.id
    JOIN tipos_vehiculo tv ON v.IDtipo_vehiculo = tv.id
    WHERE v.estado = 'PENDIENTE_BAJA' AND v.activo = 1
    ORDER BY v.id DESC
  `);
  return rows;
};

// Aprobar la baja definitiva del vehículo
export const aprobarBajaVehiculoService = async (IDvehiculo) => {
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    // 1. Verificar que el vehículo exista y esté en estado PENDIENTE_BAJA
    const [[vehiculo]] = await conn.query(
      `
      SELECT v.id, v.IDrepartidor, r.IDvehiculo_activo
      FROM vehiculos_repartidor v
      JOIN repartidores r ON r.id = v.IDrepartidor
      WHERE v.id = ? AND v.estado = 'PENDIENTE_BAJA'
      `,
      [IDvehiculo]
    );

    if (!vehiculo) {
      throw new Error('El vehículo no existe o no tiene una solicitud de baja pendiente.');
    }

    // 2. Dar de baja lógica (activo = 0) y actualizar estado
    await conn.query(
      `UPDATE vehiculos_repartidor SET activo = 0, estado = 'BAJA' WHERE id = ?`,
      [IDvehiculo]
    );

    // 3. Si era el vehículo activo del repartidor, desvincularlo
    if (Number(vehiculo.IDvehiculo_activo) === Number(IDvehiculo)) {
      await conn.query(
        `UPDATE repartidores SET IDvehiculo_activo = NULL WHERE id = ?`,
        [vehiculo.IDrepartidor]
      );
    }

    await conn.commit();

    return {
      message: 'Baja de vehículo aprobada y procesada definitivamente.',
      IDvehiculo: Number(IDvehiculo)
    };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
};

// Rechazar la solicitud de baja de un vehículo (vuelve a estado APROBADO)
export const rechazarBajaVehiculoService = async (IDvehiculo, motivoRechazo = null) => {
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    // 1. Verificar que el vehículo exista y esté en estado PENDIENTE_BAJA
    const [[vehiculo]] = await conn.query(
      `
      SELECT id, estado
      FROM vehiculos_repartidor
      WHERE id = ? AND estado = 'PENDIENTE_BAJA'
      `,
      [IDvehiculo]
    );

    if (!vehiculo) {
      throw new Error('El vehículo no existe o no tiene una solicitud de baja pendiente.');
    }

    // 2. Revertir el estado a 'APROBADO' y registrar opcionalmente el motivo del rechazo
    await conn.query(
      `UPDATE vehiculos_repartidor 
       SET estado = 'APROBADO', motivo_rechazo = ? 
       WHERE id = ?`,
      [motivoRechazo ? String(motivoRechazo).trim() : null, IDvehiculo]
    );

    await conn.commit();

    return {
      message: 'Solicitud de baja rechazada. El vehículo vuelve a estar aprobado.',
      IDvehiculo: Number(IDvehiculo)
    };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
};