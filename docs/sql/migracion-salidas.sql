-- =====================================================================================
-- Control de permisos - Módulo Salidas
--
-- Una salida es la autorización para dejar el puesto de trabajo e ir a una reunión o
-- diligencia oficial: no es un permiso ni vacaciones. Por eso vive en su propia tabla
-- (PERMISO_SALIDA) y no cuenta días hábiles, jornada ni límites de PERMISO_PARAMETRO.
--
-- Del flujo de los permisos conserva el área: ID_AREA es el área del empleado cuando se
-- registró la salida y decide quién la ve y quién la modifica. Anular no borra: ESTADO
-- pasa a ANULADO.
--
-- La fecha y hora de salida puede ser futura (hoy se registra la de mañana a las 20:00):
-- el tiempo fuera empieza a correr cuando llega esa fecha y hora. FECHA_REGRESO la
-- escribe el botón "Registrar regreso" con la hora del servidor, y ahí se guarda en
-- MINUTOS el tiempo que el empleado estuvo fuera.
--
-- Ejecutar una sola vez en el esquema TRANSACIONES_SOPORTE.
-- =====================================================================================

CREATE TABLE PERMISO_SALIDA (
    ID_SALIDA        NUMBER(10)     NOT NULL,
    ID_EMPLEADO      NUMBER(10)     NOT NULL,
    CARGO            VARCHAR2(150 CHAR) NOT NULL,
    LUGAR            VARCHAR2(200 CHAR) NOT NULL,
    ASUNTO           VARCHAR2(1000 CHAR) NOT NULL,
    FECHA_SALIDA     DATE           NOT NULL,
    FECHA_REGRESO    DATE,
    MINUTOS          NUMBER(10)     DEFAULT 0 NOT NULL,
    FECHA_SOLICITUD  DATE           DEFAULT SYSDATE NOT NULL,
    ESTADO           VARCHAR2(10)   DEFAULT 'ACTIVO' NOT NULL,
    FECHA_REGISTRO   DATE           DEFAULT SYSDATE NOT NULL,
    ID_AREA          NUMBER(10)     NOT NULL,
    CONSTRAINT PK_PERMISO_SALIDA PRIMARY KEY (ID_SALIDA),
    CONSTRAINT CK_PERMISO_SALIDA_ESTADO CHECK (ESTADO IN ('ACTIVO', 'ANULADO')),
    CONSTRAINT CK_PERMISO_SALIDA_REGRESO CHECK (FECHA_REGRESO IS NULL OR FECHA_REGRESO >= FECHA_SALIDA),
    CONSTRAINT FK_PERMISO_SALIDA_AREA FOREIGN KEY (ID_AREA) REFERENCES PERMISO_AREA (ID_AREA)
);
CREATE INDEX IX_PERMISO_SALIDA_EMPLEADO ON PERMISO_SALIDA (ID_EMPLEADO, ESTADO);
-- La pantalla pide las salidas desde una fecha (FECHA_SALIDA >= :desde).
CREATE INDEX IX_PERMISO_SALIDA_FECHA ON PERMISO_SALIDA (FECHA_SALIDA);
CREATE INDEX IX_PERMISO_SALIDA_AREA ON PERMISO_SALIDA (ID_AREA);

COMMENT ON TABLE PERMISO_SALIDA IS 'Control de permisos: salidas del puesto de trabajo para reuniones o diligencias, una por fila. No son permisos: no cuentan días hábiles ni suman en los límites de PERMISO_PARAMETRO. Anular no borra: ESTADO pasa a ANULADO.';
COMMENT ON COLUMN PERMISO_SALIDA.ID_SALIDA IS 'Número de la salida (llave primaria). La API asigna el siguiente con la tabla bloqueada.';
COMMENT ON COLUMN PERMISO_SALIDA.ID_EMPLEADO IS 'Empleado que sale (corresponde a EMPLEADOS_IHSS.EMPLEADOS_IHSS_ID).';
COMMENT ON COLUMN PERMISO_SALIDA.CARGO IS 'Cargo del funcionario o empleado, tal como se escribió al registrar la salida.';
COMMENT ON COLUMN PERMISO_SALIDA.LUGAR IS 'Lugar donde se desarrollará la reunión o diligencia.';
COMMENT ON COLUMN PERMISO_SALIDA.ASUNTO IS 'Descripción o asunto a tratar, hasta 1000 caracteres.';
COMMENT ON COLUMN PERMISO_SALIDA.FECHA_SALIDA IS 'Fecha y hora en que el empleado deja el puesto de trabajo. Puede ser futura: el tiempo fuera corre a partir de ella.';
COMMENT ON COLUMN PERMISO_SALIDA.FECHA_REGRESO IS 'Fecha y hora en que el empleado volvió al puesto de trabajo. Vacía mientras la salida sigue abierta; la escribe el botón "Registrar regreso" con la hora del servidor (SYSDATE) y ahí la salida queda cerrada.';
COMMENT ON COLUMN PERMISO_SALIDA.MINUTOS IS 'Minutos que el empleado estuvo fuera, calculados al registrar el regreso (FECHA_REGRESO - FECHA_SALIDA). 0 mientras la salida sigue abierta.';
COMMENT ON COLUMN PERMISO_SALIDA.FECHA_SOLICITUD IS 'Fecha y hora del sistema en que se registró la solicitud (SYSDATE). No cambia al editar.';
COMMENT ON COLUMN PERMISO_SALIDA.ESTADO IS 'ACTIVO o ANULADO. Programada, en curso y finalizada no se guardan: la pantalla los calcula con FECHA_SALIDA y FECHA_REGRESO.';
COMMENT ON COLUMN PERMISO_SALIDA.FECHA_REGISTRO IS 'Fecha y hora en que se registró la fila (SYSDATE).';
COMMENT ON COLUMN PERMISO_SALIDA.ID_AREA IS 'Área del empleado al registrar la salida (llave foránea a PERMISO_AREA). Se conserva aunque el empleado cambie de área: decide quién puede verla y editarla.';

COMMIT;
