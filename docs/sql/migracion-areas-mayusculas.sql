-- =====================================================================================
-- Control de permisos - Nombres de área en mayúsculas
--
-- Las áreas nuevas ya se guardan en mayúsculas; las primeras (Desarrollo, Soporte, Proyectos)
-- se crearon antes de esa regla. Este script las pasa a mayúsculas.
-- Solo cambia las que no chocan con otra del mismo departamento que ya tenga ese nombre en
-- mayúsculas (UQ_PERMISO_AREA_NOMBRE); si alguna choca, la consulta del paso 1 la muestra.
-- =====================================================================================

-- 1. Áreas que chocarían (debería no devolver filas).
SELECT A.ID_AREA, A.NOMBRE, A.DEPARTAMENTO_IHSS_ID
  FROM PERMISO_AREA A
 WHERE A.NOMBRE <> UPPER(A.NOMBRE)
   AND EXISTS (SELECT 1 FROM PERMISO_AREA B
                WHERE B.DEPARTAMENTO_IHSS_ID = A.DEPARTAMENTO_IHSS_ID
                  AND B.ID_AREA <> A.ID_AREA
                  AND UPPER(B.NOMBRE) = UPPER(A.NOMBRE));

-- 2. El cambio.
UPDATE PERMISO_AREA A
   SET A.NOMBRE = UPPER(A.NOMBRE)
 WHERE A.NOMBRE <> UPPER(A.NOMBRE)
   AND NOT EXISTS (SELECT 1 FROM PERMISO_AREA B
                    WHERE B.DEPARTAMENTO_IHSS_ID = A.DEPARTAMENTO_IHSS_ID
                      AND B.ID_AREA <> A.ID_AREA
                      AND UPPER(B.NOMBRE) = UPPER(A.NOMBRE));

COMMIT;

SELECT ID_AREA, NOMBRE, DEPARTAMENTO_IHSS_ID FROM PERMISO_AREA ORDER BY ID_AREA;
