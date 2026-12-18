--[[
Balance LED (Pablo 2026-12-18): "el mayor problema ... es el balance de blancos, los colores, culpa de la luz led".
Pablo eligio corregirlo con el balance de blancos de TODA la foto (no con una mascara sobre las personas).

Va despues del balance por la piel de Todo en un clic. El balance por la piel mueve solo la temperatura, una vez y
con topes pensados para luz de dia. Con LED la piel queda azul, verde o magenta y no alcanza. Aca:
  1. Se exporta un JPG chico de cada foto (ya revelada) y piel_led.py mide la piel: a* (magenta+/verde-) y b*
     (amarillo+/azul-).
  2. Las fotos con la piel lejos del objetivo de Pablo (a* 13.5, b* 11) se corrigen con Temperatura (b*) y Matiz
     (a*) a la vez.
  3. Se vuelven a medir solo esas fotos y se corrige lo que falto, con la respuesta real de cada foto (cuanto se
     movio la piel con el primer cambio). Con luz LED la piel no responde como con luz de dia, y asi no hace falta
     adivinar.
Las fotos con la piel ya bien (luz normal) no se tocan. Es un paso aparte del historial ("After RAW: balance LED"),
asi se puede deshacer. Registro: %TEMP%\after_raw_led_registro.txt
]]

local LrExportSession = import 'LrExportSession'
local LrFileUtils = import 'LrFileUtils'
local LrPathUtils = import 'LrPathUtils'
local LrTasks = import 'LrTasks'

local Comun = require 'Comun'

local BalanceLed = {}

BalanceLed.HISTORIAL = 'After RAW: balance LED'

local OBJ_A, OBJ_B = 13.5, 11.0 -- piel de Pablo (mediana de ~10.200 caras de sus ediciones, piel_balance.py)
-- cuando se considera que la piel esta mal (en Lab): azul/fria, verde/magenta, o muy naranja
local LIMITE_FRIO, LIMITE_CALIDO, LIMITE_MATIZ = 6, 12, 5
local TOLERANCIA = 3 -- ya esta bien: no se sigue corrigiendo
local FUERZA = 0.9 -- deja un poquito de la luz del lugar
local VUELTAS = 3 -- la ultima medicion solo queda en el registro si ya no hace falta otra
-- respuesta de la piel por defecto (primera vuelta): b* por mired medido en Cintia y Alex (piel_balance.py);
-- a* por punto de Matiz estimado. Desde la segunda vuelta se usa lo que se movio de verdad en cada foto.
local B_POR_MIRED, A_POR_MATIZ = -0.528, 0.25
local B_POR_MIRED_RANGO, A_POR_MATIZ_RANGO = { -1.5, -0.15 }, { 0.08, 1.0 }
-- topes por vuelta y en total
local MAX_MIRED_VUELTA, MAX_MATIZ_VUELTA = 80, 25
local TEMP_MIN, TEMP_MAX, MATIZ_TOTAL = 2500, 12000, 40

local function limitar(v, a, b) return math.max(a, math.min(b, v)) end

local function partir(linea)
	local c = {}
	for campo in string.gmatch(linea, '[^\t]+') do c[#c + 1] = campo end
	return c
end

-- exporta JPG chicos de 'fotos' y devuelve { [foto] = { a, b } } con la piel medida
local function medir(prefs, fotos, progreso, texto)
	local carpeta = Comun.temporal('after_raw_led')
	LrFileUtils.createAllDirectories(carpeta)
	local sesion = LrExportSession {
		photosToExport = fotos,
		exportSettings = {
			LR_export_destinationType = 'specificFolder', LR_export_destinationPathPrefix = carpeta,
			LR_export_useSubfolder = false, LR_collisionHandling = 'rename', LR_reimportExportedPhoto = false,
			LR_format = 'JPEG', LR_jpeg_quality = 0.8, LR_export_colorSpace = 'sRGB',
			LR_size_doConstrain = true, LR_size_resizeType = 'longEdge', LR_size_maxWidth = 800, LR_size_maxHeight = 800,
			LR_size_units = 'pixels', LR_size_doNotEnlarge = true, LR_outputSharpeningOn = false,
			LR_useWatermark = false, LR_minimizeEmbeddedMetadata = true, LR_export_postProcessing = 'doNothing',
		},
	}
	local lineas, deLinea, hechas = {}, {}, 0
	for _, rendicion in sesion:renditions() do
		if progreso:isCanceled() then break end
		local ok, ruta = rendicion:waitForRender()
		hechas = hechas + 1
		progreso:setCaption(string.format('%s: mirando %d de %d fotos', texto, hechas, #fotos))
		progreso:setPortionComplete(hechas, #fotos)
		if ok and ruta then
			lineas[#lineas + 1] = ruta
			deLinea[#lineas] = rendicion.photo
		end
	end
	if progreso:isCanceled() or #lineas == 0 then LrFileUtils.delete(carpeta); return {} end
	progreso:setCaption(texto .. ': midiendo la piel')
	local base = Comun.temporal('after_raw_led')
	local lista, salida = base .. '_lista.txt', base .. '_salida.tsv'
	local fh = assert(io.open(lista, 'w'))
	for i, l in ipairs(lineas) do fh:write(i, '\t', l, '\n') end
	fh:close()
	local codigo, log = Comun.python(prefs, { Comun.script('piel_led.py'), lista, salida })
	LrFileUtils.delete(lista)
	LrFileUtils.delete(carpeta)
	local res = {}
	local fs = io.open(salida, 'r')
	if not fs then return nil, Comun.problema(log, 'piel_led.py terminó con código ' .. tostring(codigo)) end
	fs:read('*l')
	for linea in fs:lines() do
		local c = partir(linea)
		local foto, a, b = deLinea[tonumber(c[1])], tonumber(c[2]), tonumber(c[3])
		if foto and a and b then res[foto] = { a = a, b = b } end
	end
	fs:close()
	LrFileUtils.delete(salida)
	return res
end

local function mal(m)
	local db = m.b - OBJ_B
	return db < -LIMITE_FRIO or db > LIMITE_CALIDO or math.abs(m.a - OBJ_A) > LIMITE_MATIZ
end

local function bien(m)
	return math.abs(m.b - OBJ_B) <= TOLERANCIA and math.abs(m.a - OBJ_A) <= TOLERANCIA
end

-- fotos: las que reveló Todo en un clic (RAW). Devuelve cuantas fotos cambio, o nil y el problema.
function BalanceLed.corregir(catalogo, prefs, fotos, progreso)
	local reg = {}
	local function anotar(...) reg[#reg + 1] = string.format(...) end
	local function guardar()
		local fh = io.open(LrPathUtils.child(LrPathUtils.getStandardFilePath('temp'), 'after_raw_led_registro.txt'), 'w')
		if fh then fh:write(os.date('%Y-%m-%d %H:%M:%S'), '\n', table.concat(reg, '\n'), '\n'); fh:close() end
	end
	local function nombre(foto)
		local ok, n = LrTasks.pcall(function() return foto:getFormattedMetadata('fileName') end)
		return ok and tostring(n) or '?'
	end

	-- estado de cada foto: balance de partida y lo que se movio en cada vuelta
	local estado = {}
	local medidas, problema = medir(prefs, fotos, progreso, 'Balance LED')
	if not medidas then anotar('fallo la medicion: %s', tostring(problema)); guardar(); return nil, problema end
	local pendientes = {}
	for _, foto in ipairs(fotos) do
		local m = medidas[foto]
		if m and mal(m) then
			local ok, ds = LrTasks.pcall(function() return foto:getDevelopSettings() end)
			local t, tinte = ok and ds and tonumber(ds.Temperature), ok and ds and tonumber(ds.Tint)
			if t and tinte and t > 0 then
				estado[foto] = { t0 = t, m0 = tinte, t = t, m = tinte, medida = m }
				pendientes[#pendientes + 1] = foto
			end
		end
	end
	anotar('fotos: %d, con piel medida: %d, con piel fuera de lugar (LED): %d', #fotos,
		(function() local n = 0 for _ in pairs(medidas) do n = n + 1 end return n end)(), #pendientes)

	local cambiadas = {}
	for vuelta = 1, VUELTAS do
		if #pendientes == 0 or progreso:isCanceled() then break end
		local cambios = {}
		for _, foto in ipairs(pendientes) do
			local e = estado[foto]
			local m = e.medida
			-- respuesta de esta foto: la de la vuelta anterior si se movio lo suficiente, si no la de por defecto
			local sB, sA = B_POR_MIRED, A_POR_MATIZ
			if e.antes and math.abs(e.dMired or 0) >= 8 then
				sB = limitar((m.b - e.antes.b) / e.dMired, B_POR_MIRED_RANGO[1], B_POR_MIRED_RANGO[2])
			end
			-- (el a* tambien se mueve con la temperatura: la respuesta al Matiz solo se aprende si la temperatura
			-- casi no cambio en la vuelta anterior)
			if e.antes and math.abs(e.dMatiz or 0) >= 4 and math.abs(e.dMired or 0) < 15 then
				sA = limitar((m.a - e.antes.a) / e.dMatiz, A_POR_MATIZ_RANGO[1], A_POR_MATIZ_RANGO[2])
			end
			local dMired = limitar(FUERZA * (OBJ_B - m.b) / sB, -MAX_MIRED_VUELTA, MAX_MIRED_VUELTA)
			-- en la primera vuelta el Matiz va a la mitad: al corregir la temperatura el a* de la piel tambien cambia
			-- (luz azul: la piel se ve violeta), y la revision termina de acomodarlo con la piel ya medida
			local mitad = vuelta == 1 and 0.5 or 1
			local dMatiz = limitar(mitad * FUERZA * (OBJ_A - m.a) / sA, -MAX_MATIZ_VUELTA, MAX_MATIZ_VUELTA)
			local t = limitar(1e6 / (1e6 / e.t + dMired), TEMP_MIN, TEMP_MAX)
			t = math.floor(t / 10 + 0.5) * 10
			local tinte = math.floor(limitar(e.m + dMatiz, e.m0 - MATIZ_TOTAL, e.m0 + MATIZ_TOTAL) + 0.5)
			tinte = limitar(tinte, -150, 150)
			anotar('vuelta %d\t%s\tpiel a %.1f b %.1f\t%d K %+d -> %d K %+d', vuelta, nombre(foto), m.a, m.b, e.t, e.m, t, tinte)
			if math.abs(t - e.t) >= 10 or tinte ~= e.m then
				e.dMired, e.dMatiz = 1e6 / t - 1e6 / e.t, tinte - e.m
				e.antes = m
				e.t, e.m = t, tinte
				cambios[#cambios + 1] = foto
			end
		end
		if #cambios == 0 then break end
		catalogo:withWriteAccessDo('After RAW: balance LED', function()
			for _, foto in ipairs(cambios) do
				local e = estado[foto]
				foto:applyDevelopSettings({ WhiteBalance = 'Custom', Temperature = e.t, Tint = e.m }, BalanceLed.HISTORIAL)
				cambiadas[foto] = true
			end
		end, { timeout = 300 })
		-- medir de nuevo solo las que cambiaron; siguen las que todavia no quedaron bien
		local nuevas = medir(prefs, cambios, progreso, string.format('Balance LED (revisión %d)', vuelta)) or {}
		pendientes = {}
		for _, foto in ipairs(cambios) do
			local m = nuevas[foto]
			if m then
				estado[foto].medida = m
				if bien(m) then
					anotar('ok\t%s\tpiel a %.1f b %.1f', nombre(foto), m.a, m.b)
				else
					pendientes[#pendientes + 1] = foto
				end
			end
		end
	end
	for _, foto in ipairs(pendientes) do
		local m = estado[foto].medida
		anotar('queda\t%s\tpiel a %.1f b %.1f', nombre(foto), m.a, m.b)
	end
	local n = 0
	for _ in pairs(cambiadas) do n = n + 1 end
	anotar('fotos cambiadas: %d', n)
	guardar()
	return n
end

return BalanceLed
