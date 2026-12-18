--[[ Nucleo de "Todo en un clic" y "Rechazar fotos malas" (TodoEnUnClic.lua y RechazarFotos.lua lo llaman).
modo 'todo': los 5 pasos. modo 'rechazar': solo el paso 1, con el mismo resumen y deslizador.
Hace de una vez, sobre las fotos elegidas (o todas las de la vista si no hay ninguna elegida):
  1. Rechazar fotos malas   (calidad.py del proyecto "rechazar-fotos-malas", al lado de este)
  2. Editar como JANOS      (predecir.py + el preset de las preferencias, igual que el comando de siempre)
  3. Blanco y negro para repetidas (encuadre.py byn + Encuadre.aplicarByN)
  4. Encuadrar automaticamente     (encuadre.py recortar; no toca fotos que ya tenian recorte)
  5. La imagen dentro de la imagen (rescatar.py, Rescate.lua): de las que el paso 1 rechaza, las que tienen una
     cara nitida no se rechazan: se editan como JANOS y se recortan a esa cara; con 2 o mas caras nitidas, una
     copia virtual por cada cara de mas. (Pablo, 2026-12-08: automatico sobre las que rechaza Todo en un clic.)
Primero mira todo sin tocar nada; despues muestra un resumen con una casilla por paso y pide UNA confirmacion.
En el resumen, dos deslizadores de 5 niveles (Pablo, 2026-12-08): intensidad del rechazo (calidad.py escribe el
veredicto de cada nivel, v1..v5) y exigencia de nitidez de la cara para rescatar (Rescate.NITIDA). Se recuerdan.
Las rechazadas (las de antes y las nuevas) se saltean en los pasos 2 a 4. No borra nada.
Todo se escribe en un solo paso del historial (un Ctrl+Z lo deshace entero), salvo las copias virtuales del
paso 5, que son un paso aparte.
La logica de cada paso es la de los comandos sueltos (Encuadre.lua, predecir.py, calidad.py): si se corrigen
ahi, este comando toma la correccion solo. Lo unico propio es revelarAjustes (lo mismo que EditarComoJanos.lua).
]]
local LrApplication = import 'LrApplication'
local LrBinding = import 'LrBinding'
local LrDialogs = import 'LrDialogs'
local LrFileUtils = import 'LrFileUtils'
local LrFunctionContext = import 'LrFunctionContext'
local LrPathUtils = import 'LrPathUtils'
local LrProgressScope = import 'LrProgressScope'
local LrTasks = import 'LrTasks'
local LrView = import 'LrView'

local cargarPrefs = require 'Config'
local Comun = require 'Comun'
local Encuadre = require 'Encuadre'
local E = Encuadre.interno
local Rescate = require 'Rescate'
local Cuenta = require 'Cuenta'
local CineNucleo = require 'CineNucleo' -- "Estilo cine" como ajuste final
local Ganchos = require 'Ganchos' -- avisa el progreso a la ventana en modo noche (si está abierta)
local Mascaras = require 'Mascaras' -- sujeto a contraluz y cielo quemado con mascaras IA (2026-12-11)
local Piel = require 'Piel'
local BalanceLed = require 'BalanceLed' -- piel azul/verde/magenta con luz LED: Temperatura y Matiz (2026-12-18)
local Correcciones = require 'Correcciones' -- aprende de lo que corregiste a mano despues de la vez anterior (2026-12-11) -- retoque de piel suave con la mascara IA "Piel facial" (2026-12-11)

local TITULO = 'Todo en un clic' -- cambia segun el modo
local FORMATOS = Comun.FORMATOS_EDITAR
local TANDA_CALIDAD, TANDA_PREDECIR, TANDA_RECORTE = 120, 60, 80
local COL_RECHAZADAS = 'After RAW - Rechazadas'
local COL_DUDOSAS = 'After RAW - Dudosas (revisar)'
local COL_OJOS = 'After RAW - Ojos cerrados (revisar)' -- dudosas por parpadeo (calidad.py, 2026-12-11)
local COL_MEJORES = 'After RAW - La mejor de cada tanda' -- 3 estrellas (2026-12-11)
local COL_ENCUADRE = 'Encuadre automático'
local COL_BYN = 'Blanco y negro (repetidas)'

local function partir(linea)
	local campos = {}
	for campo in string.gmatch(linea, '[^\t]+') do campos[#campos + 1] = campo end
	return campos
end

-- calidad.py: dentro de este plugin si alguien lo copio, si no en D:\PROYECTOS\rechazar-fotos-malas
-- (la carpeta hermana del proyecto de este plugin). Python: el del plugin Rechazar (python.txt) o el de este.
local function ubicarCalidad(prefs)
	local proyecto = LrPathUtils.child(LrPathUtils.parent(LrPathUtils.parent(_PLUGIN.path)), 'rechazar-fotos-malas')
	local script
	for _, c in ipairs { LrPathUtils.child(_PLUGIN.path, 'calidad.py'), LrPathUtils.child(proyecto, 'calidad.py') } do
		if LrFileUtils.exists(c) then script = c break end
	end
	if not script then return nil end
	local py = prefs.python
	local txt = LrPathUtils.child(LrPathUtils.child(proyecto, 'RechazarFotosMalas.lrplugin'), 'python.txt')
	if LrFileUtils.exists(txt) then
		local ruta = (LrFileUtils.readFile(txt) or ''):gsub('^%s+', ''):gsub('%s+$', '')
		if ruta ~= '' and LrFileUtils.exists(ruta) then py = ruta end
	end
	return script, py
end

-- corre un script de Python que lee una lista "numero<tab>..." y escribe un .tsv con encabezado
local function correrTsv(python, argumentosAntes, lineas, argumentosDespues)
	local base = Comun.temporal('todo_en_un_clic')
	local lista, salida = base .. '_lista.txt', base .. '_salida.tsv'
	local fh = assert(io.open(lista, 'w'))
	for i, l in ipairs(lineas) do fh:write(i, '\t', l, '\n') end
	fh:close()
	LrFileUtils.delete(salida)
	local args = {}
	for _, a in ipairs(argumentosAntes) do args[#args + 1] = a end
	args[#args + 1] = lista
	args[#args + 1] = salida
	for _, a in ipairs(argumentosDespues or {}) do args[#args + 1] = a end
	local codigo, log = Comun.python({ python = python }, args)
	LrFileUtils.delete(lista)
	local fs = io.open(salida, 'r')
	if not fs then return nil, Comun.problema(log, 'Python terminó con código ' .. tostring(codigo)) end
	local columnas = partir(fs:read('*l') or '')
	local res = {}
	for linea in fs:lines() do
		local c = partir(linea)
		local fila = {}
		for k = 2, #columnas do fila[columnas[k]] = c[k] end
		res[tonumber(c[1])] = fila
	end
	fs:close()
	LrFileUtils.delete(salida)
	return res
end

-- lo mismo que aplica "Editar como JANOS": numeros de predecir.py; en JPG no se toca el balance de blancos
local function revelarAjustes(fila, esJPG)
	local a = { WhiteBalance = 'Custom' }
	for k, v in pairs(fila) do a[k] = tonumber(v) end
	if esJPG or not Comun.MODELO_PONE_BALANCE then a.WhiteBalance, a.Temperature, a.Tint = nil, nil, nil end
	-- 1.19: un balance fuera de escala (NaN, el -999999 de Lightroom, unidades equivocadas) no se escribe nunca
	local t, m = a.Temperature, a.Tint
	if t and (t ~= t or t < 2500 or t > 12000) then a.WhiteBalance, a.Temperature, a.Tint = nil, nil, nil end
	if a.Tint and (m ~= m or m < -40 or m > 40) then a.Tint = nil end
	return a
end

-- lo que el Ajuste final no puede pisar: la exposicion que el modelo calculo para cada foto (y el balance,
-- solo si Comun.MODELO_PONE_BALANCE; si no, revelarAjustes ya lo saco y el balance lo pone el Ajuste final)
local function luzDeLaFoto(a)
	local luz = {}
	for _, k in ipairs({ 'WhiteBalance', 'Temperature', 'Tint', 'Exposure2012' }) do luz[k] = a[k] end
	return luz
end

local function enTandas(lista, tamano, progreso, desde, hasta, texto, fn)
	for inicio = 1, #lista, tamano do
		if progreso:isCanceled() then return false end
		local tanda = {}
		for i = inicio, math.min(inicio + tamano - 1, #lista) do tanda[#tanda + 1] = lista[i] end
		progreso:setCaption(string.format('%s: fotos %d a %d de %d', texto, inicio, inicio + #tanda - 1, #lista))
		local ok, problema = fn(tanda)
		if not ok then return nil, problema end
		progreso:setPortionComplete(desde + (hasta - desde) * math.min(inicio + tamano - 1, #lista) / #lista, 1)
	end
	return true
end

-- Balance por la piel (2026-12-10): segunda pasada despues de escribir el revelado y el Ajuste final.
-- Agrupa las fotos en escenas (cortes de mas de 15 minutos), exporta hasta MUESTRAS_ESCENA JPG chicos por escena
-- con lo ya revelado, piel_balance.py mide la piel y devuelve la temperatura de cada escena, y se escribe en
-- todas las fotos de la escena. Es un paso aparte del historial. Devuelve cuantas fotos cambio, o nil y el problema.
-- 2026-12-13: se exportan TODAS (antes 12 por escena): la piel quemada se corrige foto por foto, cada una con su
-- cara (con 12 de muestra y la mediana de la escena, en Entrega Diplomas muchas caras quemadas quedaban igual)
local MUESTRAS_ESCENA, CORTE_ESCENA = 100000, 15 * 60
local TEMP_MIN, TEMP_MAX, CAMBIO_MAX_TEMP = 2500, 12000, 2000
-- piel azul (Corporativo Pilar 2026-12-17): probado en las fotos del evento; entera ponia amarillas las pantallas LED
local AZUL_K = 0.75
-- "Cuantas a blanco y negro" (1.19): el fotografo elige "C de cada D" fotos casi iguales (C = 0: ninguna). Por defecto
-- la regla de Pablo: 1 de cada 3. La mejor de la tanda nunca pasa.
local BYN_MAX_CUANTAS, BYN_MAX_DE = 9, 20
local function bynValores(c, d)
	d = math.max(2, math.min(BYN_MAX_DE, math.floor((tonumber(d) or 3) + 0.5)))
	c = math.max(0, math.min(BYN_MAX_CUANTAS, d - 1, math.floor((tonumber(c) or 1) + 0.5)))
	return c, d
end
-- deslizador 0..9 (Pablo 2026-12-11): 0 = ninguna, 1 = 1 de cada 10, ... 8 = 1 de cada 3, 9 = 1 de cada 2
local function bynDeNivel(n)
	n = math.max(0, math.min(9, math.floor((tonumber(n) or 8) + 0.5)))
	if n == 0 then return 0, 3 end
	return 1, 11 - n
end
local function bynNivel(c, d)
	if (tonumber(c) or 1) == 0 then return 0 end
	return math.max(1, math.min(9, 11 - (tonumber(d) or 3)))
end
local function bynTexto(c, d)
	if c == 0 then return 'ninguna' end
	return string.format('%d de cada %d', c, d)
end
-- Balance "Autom." de Lightroom en cada foto, como cuando Pablo lo elige a mano en Revelar (2026-12-11).
-- applyDevelopSettings{ WhiteBalance = 'Auto' } solo cambia el nombre del menu: la temperatura y el matiz quedan
-- los de antes (probado en JPH08305/08307: "Autom." con 5050/+4). Un ajuste del plugin tampoco sirve (WB a 1500 K).
-- Lo unico que lo calcula de verdad es LrDevelopController.setAutoWhiteBalance(), que trabaja sobre la foto
-- abierta en Revelar: se abre cada foto, se pide el automatico y se vuelve al modulo y la seleccion de antes.
local function balanceAutomatico(catalogo, fotos, progreso)
	local LrApplicationView = import 'LrApplicationView'
	local LrDevelopController = import 'LrDevelopController'
	local moduloAntes = LrApplicationView.getCurrentModuleName()
	local activaAntes, selAntes = catalogo:getTargetPhoto(), catalogo:getTargetPhotos()
	local function idDe(f) return f and f.localIdentifier end
	LrApplicationView.switchToModule('develop')
	LrTasks.sleep(1)
	local hechas = 0
	for i, foto in ipairs(fotos) do
		if progreso:isCanceled() then break end
		progreso:setPortionComplete(i - 1, #fotos)
		progreso:setCaption(string.format('Balance automático: foto %d de %d', i, #fotos))
		catalogo:setSelectedPhotos(foto, {})
		local espera = 0
		while idDe(catalogo:getTargetPhoto()) ~= foto.localIdentifier and espera < 50 do
			LrTasks.sleep(0.1); espera = espera + 1
		end
		-- si Revelar no llego a abrir esta foto, no se toca (el automatico iria a otra)
		if idDe(catalogo:getTargetPhoto()) == foto.localIdentifier then
			LrTasks.sleep(0.15)
			local _, t0 = LrTasks.pcall(LrDevelopController.getValue, 'Temperature')
			local _, m0 = LrTasks.pcall(LrDevelopController.getValue, 'Tint')
			if LrTasks.pcall(LrDevelopController.setAutoWhiteBalance) then
				hechas = hechas + 1
				LrTasks.sleep(0.15)
				-- Pablo 2026-12-11: el automatico con un 25% menos de correccion. Se queda con una parte
				-- (Comun.BALANCE_AUTO_FUERZA) del cambio: la temperatura en mired, el matiz en puntos.
				local k = Comun.BALANCE_AUTO_FUERZA or 1
				local _, t1 = LrTasks.pcall(LrDevelopController.getValue, 'Temperature')
				local _, m1 = LrTasks.pcall(LrDevelopController.getValue, 'Tint')
				t0, t1, m0, m1 = tonumber(t0), tonumber(t1), tonumber(m0), tonumber(m1)
				if t0 and t1 and m0 and m1 and t0 > 0 and t1 > 0 then
					local dMired, dTinte = k * (1e6 / t1 - 1e6 / t0), k * (m1 - m0)
					-- 2026-12-16: en luz normal, tope cerca de la camara (ver Comun.BALANCE_AUTO_TOPE_MIRED)
					local led = math.abs(1e6 / t1 - 1e6 / t0) > (Comun.BALANCE_AUTO_LED_MIRED or 1e9)
					if not led and Comun.BALANCE_AUTO_TOPE_MIRED then
						local tm, tt = Comun.BALANCE_AUTO_TOPE_MIRED, Comun.BALANCE_AUTO_TOPE_TINTE or 1e9
						dMired = math.max(-tm, math.min(tm, dMired))
						dTinte = math.max(-tt, math.min(tt, dTinte))
					end
					-- hacia lo frio (menos Kelvin = mas mired) nunca mas que el tope, ni con luz de color
					local frio = Comun.BALANCE_AUTO_TOPE_FRIO_MIRED
					if frio and dMired > frio then dMired = frio; led = false end
					if k < 1 or not led then
						local t = math.floor(1e6 / (1e6 / t0 + dMired) / 10 + 0.5) * 10
						local m = math.floor(m0 + dTinte + 0.5)
						LrTasks.pcall(LrDevelopController.setValue, 'Temperature', t)
						LrTasks.pcall(LrDevelopController.setValue, 'Tint', m)
					end
				end
			end
			LrTasks.sleep(0.15)
		end
	end
	progreso:setPortionComplete(#fotos, #fotos)
	if activaAntes then pcall(function() catalogo:setSelectedPhotos(activaAntes, selAntes or {}) end) end
	if moduloAntes and moduloAntes ~= 'develop' then pcall(LrApplicationView.switchToModule, moduloAntes) end
	return hechas
end

local function balancePorPiel(context, catalogo, prefs, fotos, progreso)
	local LrExportSession = import 'LrExportSession'
	-- registro de la ultima pasada (2026-12-11: en el acto del jardin no dejo ningun paso y no se sabia por que)
	local reg = {}
	local function anotar(...) reg[#reg + 1] = string.format(...) end
	local function guardar()
		local fh = io.open(LrPathUtils.child(LrPathUtils.getStandardFilePath('temp'), 'after_raw_piel_registro.txt'), 'w')
		if fh then fh:write(os.date('%Y-%m-%d %H:%M:%S'), '\n', table.concat(reg, '\n'), '\n'); fh:close() end
	end
	local lista = {}
	local sinTemp, errorDs = 0, nil
	for _, foto in ipairs(fotos) do
		local ok, ds = LrTasks.pcall(function() return foto:getDevelopSettings() end)
		local hora = foto:getRawMetadata('dateTimeOriginal') or foto:getRawMetadata('dateTime') or 0
		-- 2026-12-13 (Pablo: caras muy claras en Entrega Diplomas): con pcall comun getDevelopSettings fallaba siempre
		-- ("temperatura legible: 0" en 948 y 1010 fotos) y esta pasada no hacia nada, ni la de piel quemada.
		-- Ahora LrTasks.pcall, y sin temperatura igual se mide la piel para la exposicion.
		if ok and ds then
			local t = tonumber(ds.Temperature)
			if not t then sinTemp = sinTemp + 1 end
			lista[#lista + 1] = { foto = foto, hora = hora, temp = t, exp = tonumber(ds.Exposure2012), con = tonumber(ds.Contrast2012) }
		elseif not ok and not errorDs then
			errorDs = tostring(ds)
		end
	end
	anotar('fotos: %d, legibles: %d, sin temperatura: %d', #fotos, #lista, sinTemp)
	if errorDs then anotar('error al leer los ajustes: %s', errorDs) end
	if #lista == 0 then guardar(); return 0 end
	table.sort(lista, function(x, y) return x.hora < y.hora end)
	local escenas, escena = {}, nil
	for i, f in ipairs(lista) do
		if not escena or f.hora - lista[i - 1].hora > CORTE_ESCENA then escena = {}; escenas[#escenas + 1] = escena end
		f.escena = #escenas
		escena[#escena + 1] = f
	end
	local muestra = {}
	for _, e in ipairs(escenas) do
		local paso = math.max(1, #e / MUESTRAS_ESCENA)
		local k = 1
		while k <= #e and #muestra < 100000 do muestra[#muestra + 1] = e[math.floor(k)]; k = k + paso end
	end
	local carpeta = Comun.temporal('after_raw_piel')
	LrFileUtils.createAllDirectories(carpeta)
	local fotosMuestra, deFoto = {}, {}
	for _, f in ipairs(muestra) do fotosMuestra[#fotosMuestra + 1] = f.foto; deFoto[f.foto] = f end
	local sesion = LrExportSession {
		photosToExport = fotosMuestra,
		exportSettings = {
			LR_export_destinationType = 'specificFolder', LR_export_destinationPathPrefix = carpeta,
			LR_export_useSubfolder = false, LR_collisionHandling = 'rename', LR_reimportExportedPhoto = false,
			LR_format = 'JPEG', LR_jpeg_quality = 0.8, LR_export_colorSpace = 'sRGB',
			LR_size_doConstrain = true, LR_size_resizeType = 'longEdge', LR_size_maxWidth = 800, LR_size_maxHeight = 800,
			LR_size_units = 'pixels', LR_size_doNotEnlarge = true, LR_outputSharpeningOn = false,
			LR_useWatermark = false, LR_minimizeEmbeddedMetadata = true, LR_export_postProcessing = 'doNothing',
		},
	}
	local lineas, filas, hechas = {}, {}, 0
	for _, rendicion in sesion:renditions() do
		if progreso:isCanceled() then break end
		local ok, ruta = rendicion:waitForRender()
		hechas = hechas + 1
		progreso:setCaption(string.format('Balance por la piel: mirando %d de %d fotos', hechas, #fotosMuestra))
		local f = deFoto[rendicion.photo]
		if ok and ruta and f then
			lineas[#lineas + 1] = ruta .. '\t' .. f.escena .. '\t' .. (f.temp or 5500)
			filas[#filas + 1] = f
		end
	end
	if progreso:isCanceled() then LrFileUtils.delete(carpeta); return 0 end
	if #lineas == 0 then LrFileUtils.delete(carpeta); return nil, 'Lightroom no pudo exportar las fotos para medir la piel.' end
	progreso:setCaption('Balance por la piel: midiendo las caras')
	local res, problema = correrTsv(prefs.python, { Comun.script('piel_balance.py') }, lineas)
	LrFileUtils.delete(carpeta)
	anotar('exportadas para medir: %d', #lineas)
	if not res then anotar('piel_balance.py fallo: %s', tostring(problema)); guardar(); return nil, problema end
	local tempEscena, evEscena, evFoto, tempFoto = {}, {}, {}, {}
	local azulFoto, azulEscena = {}, {} -- piel azul (2026-12-17): al menos AZUL_K de la correccion, aunque la Intensidad sea menor
	for i, f in ipairs(filas) do
		local t = res[i] and tonumber(res[i].Temperature)
		-- 2026-12-16: con "propia" la temperatura es la de esa foto (por su cara), no la de la escena
		-- 2026-12-17: una linea por foto en el registro (en Corporativo Pilar no se sabia que habia medido cada una)
		if res[i] then
			local okN, nom = LrTasks.pcall(function() return f.foto:getFormattedMetadata('fileName') end)
			anotar('%s\t%s K -> %s K\tpropia %s\tazul %s\tluz %s', okN and tostring(nom) or '?', tostring(f.temp),
				tostring(res[i].Temperature), tostring(res[i].propia), tostring(res[i].azul), tostring(res[i].luz))
		end
		if t and res[i].propia == '1' then tempFoto[f.foto] = t; azulFoto[f.foto] = res[i].azul == '1'
		elseif t then tempEscena[f.escena] = t; azulEscena[f.escena] = res[i].azul == '1' end
		local ev = res[i] and tonumber(res[i].Exposicion)
		if ev and ev < 0 then evEscena[f.escena] = true; evFoto[f.foto] = ev end
	end
	local nT, nE = 0, 0
	for _ in pairs(tempEscena) do nT = nT + 1 end
	for _ in pairs(evEscena) do nE = nE + 1 end
	local nF = 0
	for _ in pairs(evFoto) do nF = nF + 1 end
	local nA = 0
	for _, v in pairs(azulFoto) do if v then nA = nA + 1 end end
	anotar('escenas con temperatura por la piel: %d, con piel quemada: %d, fotos a bajar: %d, fotos con piel azul: %d', nT, nE, nF, nA)
	if not next(tempEscena) and not next(tempFoto) and not next(evEscena) then guardar(); return 0 end -- sin caras: queda como estaba
	local k = Comun.intensidad(prefs) -- Mi estilo > Intensidad: parte de la correccion, en mired
	-- la piel dice cuanto correr la escena entera (en mired, desde la mediana de la escena) y cada foto se corre eso
	-- desde su propio balance: con el balance automatico cada foto tiene el suyo y no se aplana la escena. Con un
	-- balance igual en toda la escena da lo mismo que antes (todas a la temperatura de la piel).
	local miredEscena, porEscena = {}, {}
	for _, f in ipairs(lista) do
		porEscena[f.escena] = porEscena[f.escena] or {}
		if f.temp then table.insert(porEscena[f.escena], 1e6 / f.temp) end
	end
	for e, v in pairs(porEscena) do table.sort(v); miredEscena[e] = v[math.floor((#v + 1) / 2)] end
	local cambiadas = 0
	catalogo:withWriteAccessDo(TITULO .. ': balance por la piel', function()
		for _, f in ipairs(lista) do
			local t = f.temp and miredEscena[f.escena] and tempEscena[f.escena]
			-- solo Temperature: el matiz queda el que tenia (el del automatico)
			local kE = azulEscena[f.escena] and math.max(k, AZUL_K) or k
			if t then t = math.floor(1e6 / (1e6 / f.temp + kE * (1e6 / t - miredEscena[f.escena])) / 10 + 0.5) * 10 end
			-- foto con su propia cara medida: se corre desde su temperatura hacia la de su cara
			local tf = f.temp and tempFoto[f.foto]
			local kF = azulFoto[f.foto] and math.max(k, AZUL_K) or k
			if tf then t = math.floor(1e6 / (1e6 / f.temp + kF * (1e6 / tf - 1e6 / f.temp)) / 10 + 0.5) * 10 end
			-- topes de seguridad (1.19): temperatura razonable y nunca mas de 1500 K de diferencia con lo que tenia
			-- 2026-12-17: pasarse del tope ya no descarta la correccion (con piel azul no se corregia nada): se recorta
			if t and t == t then t = math.max(f.temp - CAMBIO_MAX_TEMP, math.min(f.temp + CAMBIO_MAX_TEMP, t)) end
			if t and (t ~= t or t < TEMP_MIN or t > TEMP_MAX) then t = nil end
			if t and math.abs(t - f.temp) >= 10 then
				f.foto:applyDevelopSettings({ WhiteBalance = 'Custom', Temperature = t }, 'After RAW: balance por la piel')
				cambiadas = cambiadas + 1
			end
			-- piel quemada (2026-12-11): la escena entera baja la exposicion que dijo piel_balance.py
			local ev = evFoto[f.foto]
			if ev and f.exp then
				-- entera, sin Intensidad: es un tope de seguridad, no parte del estilo (con Intensidad 45 bajaba 0,31 de 0,70)
				local e = math.floor((f.exp + ev) * 100 + 0.5) / 100
				if e < f.exp - 0.04 then
					-- y algo de contraste para que no quede plana (Pablo 2026-12-13, JPH08893: bajo 0,94 EV y subio el
					-- contraste de 3 a 21, unos 20 puntos por EV). Como mucho +25.
					local cambio = { Exposure2012 = e }
					if f.con then cambio.Contrast2012 = math.min(100, f.con + math.min(25, math.floor((f.exp - e) * 20 + 0.5))) end
					f.foto:applyDevelopSettings(cambio, 'After RAW: piel no quemada')
					cambiadas = cambiadas + 1
				end
			end
		end
	end, { timeout = 300 })
	anotar('cambios escritos: %d', cambiadas)
	guardar()
	return cambiadas
end

local function todo(context, modo)
	local soloRechazar = modo == 'rechazar'
	TITULO = soloRechazar and 'Rechazar fotos malas' or 'Todo en un clic'
	local nada = {}
	LrDialogs.attachErrorDialogToFunctionContext(context)
	if not Cuenta.asegurar() then return end
	local prefs = cargarPrefs()
	local catalogo = LrApplication.activeCatalog()
	local fotos = catalogo:getTargetPhotos()

	-- juntar por archivo (las copias virtuales comparten archivo)
	local rutas, fotosDe, datos, original = {}, {}, {}, {}
	local otras, yaRechazadas = 0, 0
	for _, foto in ipairs(fotos) do
		if foto:getRawMetadata('isVideo') or not FORMATOS[foto:getRawMetadata('fileFormat')] then
			otras = otras + 1
		elseif foto:getRawMetadata('pickStatus') == -1 then
			yaRechazadas = yaRechazadas + 1
		else
			local ruta = foto:getRawMetadata('path')
			if not fotosDe[ruta] then
				fotosDe[ruta] = {}
				rutas[#rutas + 1] = ruta
				local okDs, ds = LrTasks.pcall(function() return foto:getDevelopSettings() end)
				local hora = foto:getRawMetadata('dateTimeOriginal') or foto:getRawMetadata('dateTime')
				datos[ruta] = { orientacion = okDs and ds and type(ds.orientation) == 'string' and ds.orientation or '',
					hora = hora and string.format('%.1f', hora) or '', bandera = '0', ds = okDs and ds or nil,
					esJPG = foto:getRawMetadata('fileFormat') == 'JPG' }
			end
			table.insert(fotosDe[ruta], foto)
			if not foto:getRawMetadata('isVirtualCopy') and not original[ruta] then
				original[ruta] = foto
				datos[ruta].bandera = tostring(foto:getRawMetadata('pickStatus') or 0)
			end
		end
	end
	if #rutas == 0 then
		LrDialogs.message(TITULO, 'No hay fotos RAW o JPG para trabajar (o ya estaban todas rechazadas).', 'info')
		return
	end

	local progreso = Ganchos.progresoScope { title = TITULO, functionContext = context }
	local avisos = {}

	-- lo que corregiste a mano en este catalogo despues de la vez anterior (antes de tocar nada)
	local sesgo, textoSesgo = nil, nil
	if not soloRechazar and prefs.todoAprenderCorrecciones ~= false then
		progreso:setCaption('Mirando lo que corregiste a mano')
		progreso:setIndeterminate()
		LrTasks.pcall(Correcciones.revisar, catalogo)
		local okS, s1, s2 = LrTasks.pcall(Correcciones.sesgo)
		if okS then sesgo, textoSesgo = s1, s2 end
	end

	-- 1. calidad: rechazar / dudosa, en los 5 niveles del deslizador "Intensidad" (calidad.py escribe v1..v5)
	local veredictoNivel = {} -- ruta -> { [1..5] = 'rechazar' | 'dudosa' | 'ok' | 'error' }
	local ojosCerrados = {} -- ruta -> true si calidad.py la marco por ojos cerrados
	local scriptCalidad, pyCalidad = ubicarCalidad(prefs)
	local hayCalidad = scriptCalidad ~= nil
	if not hayCalidad then
		avisos[#avisos + 1] = 'No encontré calidad.py (proyecto "rechazar-fotos-malas"): no se rechaza nada.'
	else
		local ok, problema = enTandas(rutas, TANDA_CALIDAD, progreso, 0, 0.4, 'Buscando fotos malas', function(tanda)
			local lineas = {}
			-- la hora va al final: calidad.py junta las rafagas (fotos seguidas de la misma toma) para los ojos cerrados
			for i, ruta in ipairs(tanda) do lineas[i] = ruta .. '\t' .. datos[ruta].orientacion .. '\t' .. datos[ruta].hora end
			local res, p = correrTsv(pyCalidad, { scriptCalidad, 'medir' }, lineas)
			if not res then return nil, p end
			for i, ruta in ipairs(tanda) do
				local fila = res[i] or {}
				local v = fila.veredicto or 'error'
				local niveles = {}
				for n = 1, 5 do niveles[n] = fila['v' .. n] or v end -- calidad.py viejo: el mismo en todos
				veredictoNivel[ruta] = niveles
				if fila.motivo and string.find(fila.motivo, 'ojos cerrados', 1, true) then ojosCerrados[ruta] = true end
				if tonumber(fila.gesto) then datos[ruta].gesto = fila.gesto end -- para elegir la mejor de cada tanda
				if tonumber(fila.cara) then datos[ruta].cara = tonumber(fila.cara) end -- para el retoque de piel
				if tonumber(fila.sujeto) and tonumber(fila.sujeto) > 0 then datos[ruta].sujeto = tonumber(fila.sujeto) end
				if fila.cielo == '1' then datos[ruta].cielo = true end
			end
			return true
		end)
		if ok == false then progreso:done(); return end
		if not ok then
			hayCalidad = false
			veredictoNivel = {}
			avisos[#avisos + 1] = 'No se pudo buscar fotos malas (no se rechaza nada):\n' .. string.sub(problema or '', 1, 400)
		end
	end

	if soloRechazar and not hayCalidad then
		progreso:done()
		LrDialogs.message(TITULO, table.concat(avisos, '\n\n'), 'warning')
		return
	end

	-- que fotos se rechazan con un nivel de intensidad (1 suave .. 5 estricto)
	local function planRechazo(nivel)
		local plan = { rechazar = {}, dudosas = {}, elegidasMalas = 0, sigue = {}, seRechaza = {}, ojos = {} }
		for _, ruta in ipairs(rutas) do
			local v = veredictoNivel[ruta] and veredictoNivel[ruta][nivel]
			local queda = false
			for _, foto in ipairs(fotosDe[ruta]) do
				if v == 'rechazar' and foto:getRawMetadata('pickStatus') == 1 then
					plan.elegidasMalas = plan.elegidasMalas + 1
					plan.dudosas[#plan.dudosas + 1] = foto
					queda = true
				elseif v == 'rechazar' then
					plan.rechazar[#plan.rechazar + 1] = foto
					plan.seRechaza[foto] = true
				else
					if v == 'dudosa' then
						plan.dudosas[#plan.dudosas + 1] = foto
						if ojosCerrados[ruta] then plan.ojos[#plan.ojos + 1] = foto end
					end
					queda = true
				end
			end
			if queda then plan.sigue[#plan.sigue + 1] = ruta end
		end
		return plan
	end
	-- los pasos 2-4 se calculan con el nivel mas suave (lo que mas fotos deja), el rescate con el mas estricto
	-- (lo que mas rechaza): asi el deslizador del resumen solo filtra, sin volver a mirar las fotos
	local suave, estricto = planRechazo(1), planRechazo(5)
	for _, ruta in ipairs(rutas) do
		if original[ruta] and suave.seRechaza[original[ruta]] then
			datos[ruta].bandera = '-1' -- asi encuadre.py byn la saltea
		end
	end

	-- 2. Editar como JANOS
	local preset -- el ajuste final se elige en la ventana (y se recuerda en las preferencias)
	local revelar = {} -- ruta -> ajustes (se calcula tambien para las malas, por si destildas "Rechazar")
	local ok, problema = enTandas(soloRechazar and nada or rutas, TANDA_PREDECIR, progreso, 0.4, 0.65, 'Calculando la edición', function(tanda)
		local res, p = correrTsv(prefs.python, { Comun.script('predecir.py') }, tanda,
			{ '--perfil', Comun.perfilArg(prefs), '--aprendido', Comun.carpetaAprendido() })
		if not res then return nil, p end
		for i, ruta in ipairs(tanda) do
			if res[i] then
				revelar[ruta] = Correcciones.aplicar(Comun.mezclarIntensidad(revelarAjustes(res[i], datos[ruta].esJPG),
					datos[ruta].ds, Comun.intensidad(prefs)), sesgo, datos[ruta].esJPG)
			end
		end
		return true
	end)
	if ok == false then progreso:done(); return end
	if not ok then
		revelar = {}
		avisos[#avisos + 1] = 'No se pudo calcular la edición:\n' .. string.sub(problema or '', 1, 400)
	end

	-- 3. Blanco y negro para repetidas (solo originales, sin rechazadas)
	local bynTodas, grupoDe = {}, {} -- rutas que pueden pasar a B&N (nunca la mejor de la tanda); ruta -> grupo
	local tandas = {} -- grupo -> { tam, fotos = { {ruta, pos}, ... } } para elegir cuantas segun el deslizador
	local mejoresTodas = {} -- la mejor de cada tanda de casi iguales (gente mirando y sonriendo): 3 estrellas
	local conOriginal = {}
	for _, ruta in ipairs(suave.sigue) do if original[ruta] then conOriginal[#conOriginal + 1] = ruta end end
	if #conOriginal >= 3 and not soloRechazar then
		if progreso:isCanceled() then progreso:done(); return end
		progreso:setCaption('Buscando fotos repetidas entre ' .. #conOriginal)
		local res, p = E.correr(prefs, 'byn', conOriginal, datos)
		if not res then
			avisos[#avisos + 1] = 'No se pudo buscar repetidas:\n' .. string.sub(p or '', 1, 400)
		else
			for i, fila in pairs(res) do
				local ruta = conOriginal[i]
				-- 1.19: la columna llega como numero. Antes se comparaba con '1' (texto), nunca daba igual y la mejor
				-- de cada tanda tambien pasaba a B&N (y no recibia las estrellas): en cintia y alex, 24 de 48 en B&N
				local m = tonumber(fila.mejor)
				if ruta and original[ruta] and m == 1 then
					mejoresTodas[#mejoresTodas + 1] = ruta
				elseif ruta and original[ruta] and (m == 0 or m == 2) then
					bynTodas[#bynTodas + 1] = ruta
					grupoDe[ruta] = fila.grupo
					local t = tandas[fila.grupo] or { tam = tonumber(fila.tam_grupo) or 0, fotos = {} }
					tandas[fila.grupo] = t
					t.fotos[#t.fotos + 1] = { ruta = ruta, pos = tonumber(fila.pos) or #t.fotos + 1 }
				end
			end
		end
	end
	progreso:setPortionComplete(0.8, 1)

	-- 4. Encuadrar (no se tocan las que ya tienen recorte)
	local libres, recortadas = {}, {}
	for _, ruta in ipairs(rutas) do
		if E.yaRecortada(datos[ruta].ds) then recortadas[#recortadas + 1] = ruta else libres[#libres + 1] = ruta end
	end
	local recorte = {}
	ok, problema = enTandas(soloRechazar and nada or libres, TANDA_RECORTE, progreso, 0.8, 0.9, 'Mirando el encuadre', function(tanda)
		local res, p = E.correr(prefs, 'recortar', tanda, datos)
		if not res then return nil, p end
		for i, ruta in ipairs(tanda) do
			local r = res[i]
			if r and r.CropLeft then
				recorte[ruta] = E.ajustesRecorte(r) -- recorte, o Upright vertical si las verticales se juntan
			end
		end
		return true
	end)
	if ok == false then progreso:done(); return end
	if not ok then
		recorte = {}
		avisos[#avisos + 1] = 'No se pudo calcular el encuadre:\n' .. string.sub(problema or '', 1, 400)
	end

	-- 5. La imagen dentro de la imagen: caras nitidas en las que se podrian rechazar (solo originales), con la
	-- nitidez mas baja del deslizador; el nivel elegido filtra despues
	local candidatos = {} -- ruta -> lista de recortes con su nitidez (la primera, la cara mas nitida)
	local aRescatar = {}
	for _, ruta in ipairs(rutas) do
		if not soloRechazar and original[ruta] and estricto.seRechaza[original[ruta]] then aRescatar[#aRescatar + 1] = ruta end
	end
	-- 2026-12-13, Pablo: "no puede aplicarse automaticamente a un lote completo". La imagen dentro de la imagen
	-- queda solo como comando aparte (ImagenDentro.lua), sobre las fotos que se eligen a mano.
	aRescatar = {}
	local scriptRescate = Rescate.script()
	if #aRescatar > 0 and not scriptRescate then
		avisos[#avisos + 1] = 'No encontré rescatar.py ("La imagen dentro de la imagen"): no se rescatan caras.'
	elseif #aRescatar > 0 then
		local orient = {}
		for _, ruta in ipairs(aRescatar) do orient[ruta] = datos[ruta].orientacion end
		Rescate.errores = { n = 0 }
		ok, problema = enTandas(aRescatar, TANDA_PREDECIR, progreso, 0.9, 1, 'Buscando caras nítidas en las malas', function(tanda)
			local res, p = Rescate.analizar(pyCalidad or prefs.python, scriptRescate, tanda, orient, Rescate.NITIDA[1])
			if not res then return nil, p end
			for i, ruta in ipairs(tanda) do candidatos[ruta] = res[i] end
			return true
		end)
		if ok == false then progreso:done(); return end
		if not ok then
			candidatos = {}
			avisos[#avisos + 1] = 'No se pudo buscar caras nítidas en las malas:\n' .. string.sub(problema or '', 1, 400)
		elseif Rescate.errores.n > 0 and Rescate.errores.n >= #aRescatar / 2 then
			avisos[#avisos + 1] = string.format('«La imagen dentro de la imagen» no pudo mirar %d de %d fotos:\n%s',
				Rescate.errores.n, #aRescatar, string.sub(Rescate.errores.ultimo or '', 1, 300))
		end
	end
	progreso:done()

	-- todo lo que cambia con los dos deslizadores
	-- blanco y negro: de cada tanda de n casi iguales, n * C / D (redondeado para abajo), repartidas, nunca la mejor
	local function elegirByn(seRechaza, c, d)
		local lista, nGrupos = {}, 0
		for _, t in pairs(tandas) do
			local libres = {}
			for _, x in ipairs(t.fotos) do if not seRechaza[original[x.ruta]] then libres[#libres + 1] = x end end
			table.sort(libres, function(a, b) return a.pos < b.pos end)
			local k = c > 0 and math.min(#libres, math.floor(t.tam * c / d + 1e-9)) or 0
			for j = 1, k do
				lista[#lista + 1] = libres[math.max(1, math.min(#libres, math.floor((j - 0.5) * #libres / k) + 1))].ruta
			end
			if k > 0 then nGrupos = nGrupos + 1 end
		end
		return lista, nGrupos
	end

	local function calcular(nivelRechazo, nivelRescate, bynC, bynD)
		local plan = planRechazo(nivelRechazo)
		local umbral = Rescate.NITIDA[nivelRescate]
		plan.rescates, plan.nRescates, plan.nCopias = {}, 0, 0
		for ruta, lista in pairs(candidatos) do
			if original[ruta] and plan.seRechaza[original[ruta]] then
				local pasan = {}
				for _, r in ipairs(lista) do if (r.nitidez or 1) >= umbral - 1e-6 then pasan[#pasan + 1] = r end end
				if #pasan > 0 then
					plan.rescates[ruta] = pasan
					plan.nRescates = plan.nRescates + 1
					plan.nCopias = plan.nCopias + #pasan - 1
				end
			end
		end
		local function cuantasQuedan(ruta)
			local n = 0
			for _, foto in ipairs(fotosDe[ruta]) do if not plan.seRechaza[foto] then n = n + 1 end end
			return n
		end
		plan.nRevelar, plan.nRecorte, plan.conRecorte = 0, 0, 0
		for ruta in pairs(revelar) do plan.nRevelar = plan.nRevelar + cuantasQuedan(ruta) end
		for ruta in pairs(recorte) do plan.nRecorte = plan.nRecorte + cuantasQuedan(ruta) end
		for _, ruta in ipairs(recortadas) do plan.conRecorte = plan.conRecorte + cuantasQuedan(ruta) end
		plan.byn, plan.nGrupos = elegirByn(plan.seRechaza, bynValores(bynC, bynD))
		-- estrellas: solo a las que no tienen ya (no se pisa lo que puso el fotografo)
		plan.estrellas = {}
		for _, ruta in ipairs(mejoresTodas) do
			local foto = original[ruta]
			if not plan.seRechaza[foto] and (foto:getRawMetadata('rating') or 0) == 0 then
				plan.estrellas[#plan.estrellas + 1] = foto
			end
		end
		-- retoque de piel: las que no se rechazan y tienen una cara grande (y no lo tenian de antes)
		plan.piel, plan.pielSet = {}, {}
		for _, ruta in ipairs(rutas) do
			if (datos[ruta].cara or 0) >= Piel.CARA_MINIMA and not Piel.yaTiene(datos[ruta].ds) then
				for _, foto in ipairs(fotosDe[ruta]) do
					if not plan.seRechaza[foto] then
						plan.piel[#plan.piel + 1] = foto
						plan.pielSet[foto] = true
					end
				end
			end
		end
		-- sujeto y cielo: solo la original (se escribe la lista de mascaras que ya tenia + las nuestras)
		plan.luz, plan.luzSet = {}, {}
		for _, ruta in ipairs(rutas) do
			local foto = original[ruta]
			if foto and not plan.seRechaza[foto] and (datos[ruta].sujeto or datos[ruta].cielo) then
				local ya = Mascaras.nombres(datos[ruta].ds)
				local q = {}
				if datos[ruta].sujeto and not ya[Mascaras.SUJETO] then q.sujeto = datos[ruta].sujeto end
				if datos[ruta].cielo and not ya[Mascaras.CIELO] then q.cielo = true end
				if q.sujeto or q.cielo then
					plan.luz[#plan.luz + 1] = foto
					plan.luzSet[foto] = q
				end
			end
		end
		return plan
	end

	-- resumen y una sola confirmacion (una casilla por paso; deslizadores de intensidad para 1 y 5)
	local presetByN = E.buscarPreset(E.PRESET_BYN)
	local f = LrView.osFactory()
	local p = LrBinding.makePropertyTable(context)
	p.nivelRechazo = math.max(1, math.min(5, tonumber(prefs.todoNivelRechazo) or 3))
	p.nivelRescate = math.max(1, math.min(5, tonumber(prefs.todoNivelRescate) or 3))
	p.nivelPiel = Piel.nivel(prefs.todoNivelPiel)
	p.bynCuantas, p.bynDe = bynValores(prefs.todoBynCuantas or 1, prefs.todoBynDe or 3)
	p.bynNivel = bynNivel(p.bynCuantas, p.bynDe)
	local NOMBRES_RECHAZO = { 'rechaza muy pocas', 'rechaza pocas', 'normal', 'rechaza más', 'rechaza muchas' }
	local NOMBRES_RESCATE = { 'rescata muchas', 'rescata bastantes', 'normal', 'rescata pocas', 'solo caras muy nítidas' }
	local plan
	local function actualizar()
		local nR = math.max(1, math.min(5, math.floor((tonumber(p.nivelRechazo) or 3) + 0.5)))
		local nS = math.max(1, math.min(5, math.floor((tonumber(p.nivelRescate) or 3) + 0.5)))
		if p.nivelRechazo ~= nR then p.nivelRechazo = nR end -- solo si cambia: si no, se llamaria de nuevo
		if p.nivelRescate ~= nS then p.nivelRescate = nS end
		local nB = math.max(0, math.min(9, math.floor((tonumber(p.bynNivel) or 8) + 0.5)))
		if p.bynNivel ~= nB then p.bynNivel = nB end
		local bC, bD = bynDeNivel(nB)
		p.bynCuantas, p.bynDe = bC, bD
		plan = calcular(nR, nS, bC, bD)
		p.n3 = 'Ahora: ' .. bynTexto(bC, bD) .. ' · ' .. #plan.byn .. ' fotos'
		p.t1 = string.format('1. Rechazar %d fotos malas (bandera X, colección "%s"); %d dudosas a "%s" sin tocarlas',
			#plan.rechazar - ((p.rescatar ~= false) and plan.nRescates or 0), COL_RECHAZADAS, #plan.dudosas, COL_DUDOSAS)
			.. (#plan.ojos > 0 and string.format(' (%d con ojos cerrados, también en "%s")', #plan.ojos, COL_OJOS) or '')
		p.n1 = 'Ahora: ' .. NOMBRES_RECHAZO[nR]
		p.t2 = string.format('2. Editar con After RAW %d fotos', plan.nRevelar)
		p.t3 = string.format('3. Repetidas: 3 estrellas a la mejor de cada tanda (%d, todos mirando y sonriendo) y pasar %d '
			.. 'a blanco y negro (%s, en %d tandas, nunca la mejor)', #plan.estrellas, #plan.byn, bynTexto(bC, bD), plan.nGrupos)
		p.t4 = string.format('4. Encuadrar %d fotos (colección "%s")', plan.nRecorte, COL_ENCUADRE)
		p.t5 = string.format('5. La imagen dentro de la imagen: %d de las malas tienen una cara nítida; no se rechazan, '
			.. 'se editan y se recortan a esa cara (+ %d copias virtuales)', plan.nRescates, plan.nCopias)
		p.n5 = 'Ahora: ' .. NOMBRES_RESCATE[nS]
		local nP = Piel.nivel(p.nivelPiel)
		if p.nivelPiel ~= nP then p.nivelPiel = nP end
		p.t6 = string.format('6. Piel suave en las caras: %d fotos (textura más baja y ojeras más suaves; colección "%s")',
			#plan.piel, Piel.COLECCION)
		p.n6 = 'Nivel: ' .. Piel.NOMBRES[nP]
		local nS2, nC = 0, 0
		for _, q in pairs(plan.luzSet) do
			if q.sujeto then nS2 = nS2 + 1 end
			if q.cielo then nC = nC + 1 end
		end
		p.t7 = string.format('7. Luz con máscaras IA: aclarar el sujeto a contraluz en %d fotos y bajar el cielo quemado en %d (colección "%s")',
			nS2, nC, Mascaras.COLECCION)
	end
	actualizar()
	p:addObserver('nivelRechazo', actualizar)
	p:addObserver('nivelRescate', actualizar)
	p:addObserver('rescatar', actualizar)
	p:addObserver('nivelPiel', actualizar)
	p:addObserver('bynNivel', actualizar)
	p.ajusteFinal = prefs.preset or ''
	p.rechazar = hayCalidad and (soloRechazar or prefs.todoRechazar ~= false)
	p.revelar = next(revelar) ~= nil and prefs.todoRevelar ~= false
	p.byn = (#bynTodas > 0 or #mejoresTodas > 0) and prefs.todoByn ~= false
	p.encuadrar = next(recorte) ~= nil and prefs.todoEncuadrar ~= false
	p.rescatar = next(candidatos) ~= nil and prefs.todoRescatar ~= false
	local hayPiel = false
	for _, ruta in ipairs(rutas) do if (datos[ruta].cara or 0) >= Piel.CARA_MINIMA then hayPiel = true; break end end
	p.piel = hayPiel and prefs.todoPiel ~= false
	local hayLuz = false
	for _, ruta in ipairs(rutas) do if datos[ruta].sujeto or datos[ruta].cielo then hayLuz = true; break end end
	p.luz = hayLuz and prefs.todoLuz ~= false

	local notas = {}
	if yaRechazadas > 0 then notas[#notas + 1] = yaRechazadas .. ' ya estaban rechazadas: no se tocan.' end
	if suave.elegidasMalas > 0 then notas[#notas + 1] = 'Las que salen malas pero tienen bandera blanca van a dudosas, no se rechazan.' end
	if #recortadas > 0 and not soloRechazar then notas[#notas + 1] = #recortadas .. ' ya tenían recorte y no se encuadran.' end
	if otras > 0 then notas[#notas + 1] = otras .. ' videos u otros formatos se saltean.' end
	if not soloRechazar and Comun.intensidad(prefs) < 1 then
		notas[#notas + 1] = string.format('Intensidad del revelado: %d %% (se cambia en Mi estilo).', math.floor(Comun.intensidad(prefs) * 100 + 0.5))
	end
	if not presetByN and #bynTodas > 0 then notas[#notas + 1] = 'No encontré tu preset "' .. E.PRESET_BYN .. '": el B&N usa el de Lightroom con tono automático.' end
	for _, a in ipairs(avisos) do notas[#notas + 1] = a end
	if textoSesgo then notas[#notas + 1] = textoSesgo end

	local EXTREMOS = { nivelRechazo = { 'rechaza pocas', 'rechaza muchas' }, nivelRescate = { 'rescata muchas', 'solo muy nítidas' } }
	local function deslizador(clave, texto, activo)
		return f:row {
			f:spacer { width = 22 },
			f:static_text { title = EXTREMOS[clave][1], enabled = activo },
			f:slider { value = LrView.bind(clave), min = 1, max = 5, integral = true, width = 160, enabled = activo },
			f:static_text { title = EXTREMOS[clave][2], enabled = activo },
			f:static_text { title = LrView.bind(texto), width_in_chars = 34, enabled = activo },
		}
	end
	local filas = { bind_to_object = p, spacing = f:control_spacing() }
	local function fila(x) filas[#filas + 1] = x end
	if soloRechazar then
		fila(f:static_text { title = string.format('Miré %d fotos. Esto es lo que voy a hacer:', #rutas) })
		fila(f:checkbox { value = LrView.bind 'rechazar', enabled = hayCalidad, title = LrView.bind 't1', width_in_chars = 95 })
		fila(deslizador('nivelRechazo', 'n1', hayCalidad))
		fila(f:static_text { title = 'Mové el deslizador para rechazar más o menos fotos. No se borra nada.\n'
			.. 'Queda en un solo paso del historial: un Ctrl+Z lo deshace.', fill_horizontal = 1 })
	else
		fila(f:static_text { title = string.format('Miré %d fotos. Esto es lo que voy a hacer (destildá lo que no quieras):', #rutas) })
		fila(f:checkbox { value = LrView.bind 'rechazar', enabled = hayCalidad, title = LrView.bind 't1', width_in_chars = 95 })
		fila(deslizador('nivelRechazo', 'n1', hayCalidad))
		fila(f:checkbox { value = LrView.bind 'revelar', enabled = next(revelar) ~= nil, title = LrView.bind 't2', width_in_chars = 95 })
		fila(f:row {
			f:spacer { width = 22 },
			f:static_text { title = 'Ajuste final:', enabled = LrView.bind 'revelar' },
			f:popup_menu { value = LrView.bind 'ajusteFinal', items = (Comun.opcionesPreset(prefs.preset)), width_in_chars = 40,
				enabled = LrView.bind 'revelar' },
		})
		fila(f:checkbox { value = LrView.bind 'byn', enabled = #bynTodas > 0 or #mejoresTodas > 0, title = LrView.bind 't3', width_in_chars = 95 })
		fila(f:row {
			f:spacer { width = 22 },
			f:static_text { title = 'ninguna', enabled = #bynTodas > 0 },
			f:slider { value = LrView.bind 'bynNivel', min = 0, max = 9, integral = true, width = 160, enabled = #bynTodas > 0 },
			f:static_text { title = '1 de cada 2', enabled = #bynTodas > 0 },
			f:static_text { title = LrView.bind 'n3', width_in_chars = 34, enabled = #bynTodas > 0 },
		})
		fila(f:checkbox { value = LrView.bind 'encuadrar', enabled = next(recorte) ~= nil, title = LrView.bind 't4', width_in_chars = 95 })
		fila(f:checkbox { value = LrView.bind 'piel', enabled = hayPiel, title = LrView.bind 't6', width_in_chars = 95 })
		fila(f:row {
			f:spacer { width = 22 },
			f:static_text { title = 'suave', enabled = hayPiel },
			f:slider { value = LrView.bind 'nivelPiel', min = 1, max = 3, integral = true, width = 160, enabled = hayPiel },
			f:static_text { title = 'fuerte', enabled = hayPiel },
			f:static_text { title = LrView.bind 'n6', width_in_chars = 34, enabled = hayPiel },
		})
		fila(f:checkbox { value = LrView.bind 'luz', enabled = hayLuz, title = LrView.bind 't7', width_in_chars = 95 })
		fila(f:static_text { title = 'Las rechazadas se saltean en 2, 3 y 4 (salvo las rescatadas en 5). No se borra nada.\n'
			.. 'Todo queda en un solo paso del historial: un Ctrl+Z lo deshace entero (las copias virtuales, otro).', fill_horizontal = 1 })
	end
	if #notas > 0 then
		fila(f:static_text { title = table.concat(notas, '\n'), fill_horizontal = 1, width_in_chars = 70, height_in_lines = math.min(#notas + 2, 12) })
	end
	local contenido = f:column(filas)
	local cine = false -- ajuste final "Estilo cine"
	local respuesta
	if Ganchos.confirmar and not soloRechazar then
		-- viene de la ventana en modo noche: el mismo resumen se muestra y se confirma alla (sin dialogo gris).
		-- Se mandan los conteos de cada combinacion de los dos deslizadores para que la ventana los muestre al moverlos.
		local combos = {}
		for nR = 1, 5 do
			for nS = 1, 5 do
				local pl = calcular(nR, nS, p.bynCuantas, p.bynDe)
				combos[#combos + 1] = { nR = nR, nS = nS, rechazar = #pl.rechazar, dudosas = #pl.dudosas,
					nRescates = pl.nRescates, nCopias = pl.nCopias, nRevelar = pl.nRevelar, byn = #pl.byn,
					nGrupos = pl.nGrupos, nRecorte = pl.nRecorte, nPiel = #pl.piel, nLuz = #pl.luz }
			end
		end
		-- B&N para cada "C de cada D" (con el rechazo elegido ahora), para que la ventana lo muestre al cambiarlos
		local bynCombos, base = {}, calcular(p.nivelRechazo, p.nivelRescate, 1, 3)
		for n = 0, 9 do
			local c, d = bynDeNivel(n)
			local lista, nG = elegirByn(base.seRechaza, c, d)
			bynCombos[#bynCombos + 1] = { c = c, d = d, byn = #lista, nGrupos = nG }
		end
		local habilitado = { rechazar = hayCalidad and true or false, revelar = next(revelar) ~= nil, byn = #bynTodas > 0 or #mejoresTodas > 0,
			encuadrar = next(recorte) ~= nil, rescatar = next(candidatos) ~= nil, piel = hayPiel, luz = hayLuz }
		local ok, r = LrTasks.pcall(Ganchos.confirmar, {
			titulo = TITULO, nFotos = #rutas, combos = combos, bynCombos = bynCombos, habilitado = habilitado, notas = notas,
			colRechazadas = COL_RECHAZADAS, colDudosas = COL_DUDOSAS, colEncuadre = COL_ENCUADRE,
			presets = Comun.opcionesPreset(prefs.preset),
			valores = { rechazar = p.rechazar and true or false, revelar = p.revelar and true or false,
				byn = p.byn and true or false, encuadrar = p.encuadrar and true or false,
				rescatar = p.rescatar and true or false, nivelRechazo = p.nivelRechazo, nivelRescate = p.nivelRescate,
				ajusteFinal = p.ajusteFinal or '', piel = p.piel and true or false, nivelPiel = p.nivelPiel, bynCuantas = p.bynCuantas, bynDe = p.bynDe,
				luz = p.luz and true or false },
		})
		if ok and r == 'dialogo' then
			-- la ventana dejo de contestar mientras esperaba (Pablo 2026-12-12: se cortaba sola y se perdia el
			-- analisis): se confirma con el dialogo de Lightroom en lugar de descartar todo
			respuesta = LrDialogs.presentModalDialog { title = TITULO, contents = contenido,
				actionVerb = 'Hacer todo', cancelVerb = 'Cancelar' }
		elseif not ok or type(r) ~= 'table' then return -- cancelado por vos o sin respuesta en 12 horas: no se toca nada
		else
		local function nivel(v, antes) return math.max(1, math.min(5, math.floor((tonumber(v) or antes) + 0.5))) end
		p.nivelRechazo = nivel(r.nivelRechazo, p.nivelRechazo)
		p.nivelRescate = nivel(r.nivelRescate, p.nivelRescate)
		p.bynCuantas, p.bynDe = bynValores(r.bynCuantas or p.bynCuantas, r.bynDe or p.bynDe)
		p.bynNivel = bynNivel(p.bynCuantas, p.bynDe)
		p.rechazar = habilitado.rechazar and r.rechazar == true
		p.revelar = habilitado.revelar and r.revelar == true
		p.byn = habilitado.byn and r.byn == true
		p.encuadrar = habilitado.encuadrar and r.encuadrar == true
		p.rescatar = habilitado.rescatar and r.rescatar == true
		p.piel = habilitado.piel and r.piel == true
		p.luz = habilitado.luz and r.luz == true
		p.nivelPiel = Piel.nivel(r.nivelPiel or p.nivelPiel)
		if type(r.ajusteFinal) == 'string' then p.ajusteFinal = r.ajusteFinal end
		respuesta = 'ok'
		end
	else
		respuesta = LrDialogs.presentModalDialog { title = TITULO, contents = contenido,
			actionVerb = soloRechazar and 'Rechazar' or 'Hacer todo', cancelVerb = 'Cancelar' }
	end
	if respuesta ~= 'ok' then return end
	actualizar()
	if not soloRechazar then
		prefs.preset = p.ajusteFinal or ''
		if prefs.preset == CineNucleo.VALOR then
			cine = p.revelar -- no es un preset de Lightroom: lo aplica CineNucleo despues del revelado
		elseif prefs.preset ~= '' and p.revelar then
			preset = E.buscarPreset(prefs.preset)
			if not preset then
				LrDialogs.message(TITULO, 'No encontré el ajuste "' .. prefs.preset .. '" en tu Lightroom: se edita sin ajuste final.', 'warning')
			end
		end
	end
	if soloRechazar then
		p.revelar, p.byn, p.encuadrar, p.rescatar, p.piel, p.luz = false, false, false, false, false, false
		prefs.todoNivelRechazo = p.nivelRechazo
	else
		prefs.todoRechazar, prefs.todoRevelar, prefs.todoByn, prefs.todoEncuadrar = p.rechazar, p.revelar, p.byn, p.encuadrar
		prefs.todoRescatar, prefs.todoNivelRechazo, prefs.todoNivelRescate = p.rescatar, p.nivelRechazo, p.nivelRescate
		prefs.todoPiel, prefs.todoNivelPiel, prefs.todoLuz = p.piel, Piel.nivel(p.nivelPiel), p.luz
		prefs.todoBynCuantas, prefs.todoBynDe = bynValores(p.bynCuantas, p.bynDe)
	end
	if not (p.rechazar or p.revelar or p.byn or p.encuadrar or p.rescatar or p.piel or p.luz) then return end

	-- lo que vale con los niveles elegidos
	local rechazar, dudosas, seRechaza, byn, rescates = plan.rechazar, plan.dudosas, plan.seRechaza, plan.byn, plan.rescates
	local ojos = plan.ojos
	local estrellas = p.byn and plan.estrellas or {}
	local pielSet = p.piel and plan.pielSet or {}
	local luzSet = p.luz and plan.luzSet or {}
	local nivelPiel = Piel.nivel(p.nivelPiel)
	-- 1.19: NUNCA con un ajuste del plugin (addDevelopPresetForPlugin). Lightroom lo guarda con WhiteBalance "Custom"
	-- y sin temperatura, y al volver a revelar la foto la lleva al minimo (1500 K, matiz -150): fotos verdes en
	-- cintia y alex. La mascara de piel se escribe directo en cada foto, junto con las de sujeto y cielo.
	local presetPiel = nil

	-- rescatadas: la original no se rechaza; se edita como las demas y se recorta a la cara mas nitida
	local rescata = {} -- foto original -> ruta
	if p.rescatar and p.rechazar then
		for ruta in pairs(rescates) do rescata[original[ruta]] = ruta end
	end

	-- B&N: arranca de la exposicion de la edicion recien calculada (o la que ya tenia la foto)
	local esByN = {}
	if p.byn then for _, ruta in ipairs(byn) do esByN[ruta] = true end end

	-- Estilo cine como ajuste final: se miden las sombras antes de escribir (igual que el comando suelto)
	local cineSat, cineYa, cineFotos = nil, {}, {}
	if cine then
		local progresoCine = Ganchos.progresoScope { title = TITULO, functionContext = context }
		progresoCine:setCaption('Estilo cine: mirando las sombras')
		progresoCine:setIndeterminate()
		local medir, orient = {}, {}
		for _, ruta in ipairs(rutas) do
			if revelar[ruta] then medir[#medir + 1] = ruta; orient[ruta] = datos[ruta].orientacion end
		end
		cineSat = CineNucleo.medirSombras(prefs, medir, orient) -- si falla, van con el teal normal
		cineYa = CineNucleo.yaTienen(catalogo)
		local cancelado = progresoCine:isCanceled()
		progresoCine:done()
		if cancelado then return end
	end

	local progreso2 = Ganchos.progresoScope { title = TITULO, functionContext = context }
	progreso2:setCaption('Aplicando los cambios')
	-- avance real de "Aplicar" (2026-12-11, pedido de Pablo: porcentaje en la ventana): una unidad por foto y una
	-- mas por las colecciones del final. Solo se avisa cuando cambia el porcentaje entero (como mucho 100 avisos)
	local totalAplicar, hechasAplicar, pctAplicar = 1, 0, -1
	for _, ruta in ipairs(rutas) do totalAplicar = totalAplicar + #fotosDe[ruta] end
	local function avanceAplicar()
		local pct = math.floor(hechasAplicar * 100 / totalAplicar)
		if pct ~= pctAplicar then
			pctAplicar = pct
			progreso2:setPortionComplete(hechasAplicar, totalAplicar)
		end
	end
	avanceAplicar()
	local listas ={ rechazadas = {}, dudosas = {}, encuadre = {}, byn = {}, rescate = {}, ojos = {}, estrellas = {}, piel = {}, luz = {} }
	local editadas = 0
	local editadasFotos, jpgDe = {}, {} -- para anotar lo que quedo y aprender de lo que corrijas despues
	local copiasPendientes = {} -- { foto, ruta, r, base }: copias virtuales del paso 5, se crean despues
	-- mascaras IA (sujeto, cielo, piel): se escriben AL FINAL de todo. Lightroom las calcula aparte y, mientras
	-- tanto, cualquier otro ajuste a esa foto choca con "se esta ejecutando un proceso de IA" (Pablo 2026-12-11,
	-- 002_4225.NEF): el balance automatico, la piel, el encuadre y las copias van antes.
	local mascarasPendientes = {} -- { foto, ajustes }
	local paraBalance = {} -- RAW revelados con color (sin B&N ni Estilo cine): balance por la piel despues
	local function cuerpoAplicar()
		if p.rechazar then
			for _, foto in ipairs(rechazar) do
				if not rescata[foto] then
					foto:setRawMetadata('pickStatus', -1)
					listas.rechazadas[#listas.rechazadas + 1] = foto
				end
			end
			listas.dudosas = dudosas
			listas.ojos = ojos
		elseif hayCalidad then
			listas.dudosas = dudosas
			listas.ojos = ojos
		end
		for _, ruta in ipairs(rutas) do
			for _, foto in ipairs(fotosDe[ruta]) do
				if not (p.rechazar and seRechaza[foto]) or rescata[foto] then
					local a = revelar[ruta]
					if p.revelar and a then
						local okDs, dsAntes = false, nil
						if cine then okDs, dsAntes = LrTasks.pcall(function() return foto:getDevelopSettings() end) end
						foto:applyDevelopSettings(a, 'After RAW')
						if preset then
							foto:applyDevelopPreset(preset, _PLUGIN) -- el ajuste del usuario va despues del revelado
							-- y manda en lo que define (tono, color, nitidez), salvo la luz de cada foto: si el ajuste
							-- trae exposicion fija, se vuelve a poner la del modelo (2026-12-10)
							local luz = luzDeLaFoto(a)
							if next(luz) then foto:applyDevelopSettings(luz, 'After RAW: exposición de cada foto') end
						end
						if cine and not cineYa[foto] then -- suma sobre lo que queda despues del revelado
							local base = {}
							-- dentro de withWriteAccessDo getDevelopSettings suele fallar: si falla, lo que se leyo antes
							for k, v in pairs((okDs and dsAntes) or datos[ruta].ds or {}) do base[k] = v end
							for k, v in pairs(a) do base[k] = v end
							foto:applyDevelopSettings(CineNucleo.ajustes(base, cineSat and cineSat[ruta]), 'Estilo cine')
							cineFotos[#cineFotos + 1] = foto
						end
						editadas = editadas + 1
						editadasFotos[#editadasFotos + 1] = foto
						if datos[ruta].esJPG then jpgDe[foto] = true end
						if not datos[ruta].esJPG and not cine and not (esByN[ruta] and foto == original[ruta]) then
							paraBalance[#paraBalance + 1] = foto
						end
					end
					-- mascaras IA, despues del revelado y su ajuste final. Las que se escriben como lista (sujeto, cielo,
					-- y la piel si no hay ajuste del plugin) van solo en la original: la lista parte de la que ya tenia
					local nuevas, q = {}, luzSet[foto]
					if q then
						if q.sujeto then nuevas[#nuevas + 1] = Mascaras.sujeto(q.sujeto) end
						if q.cielo then nuevas[#nuevas + 1] = Mascaras.cielo() end
						listas.luz[#listas.luz + 1] = foto
					end
					if pielSet[foto] and not presetPiel and foto == original[ruta] then nuevas[#nuevas + 1] = Piel.correccion(nivelPiel) end
					if #nuevas > 0 then
						mascarasPendientes[#mascarasPendientes + 1] = { foto = foto, ajustes = Mascaras.lista(datos[ruta].ds, nuevas) }
					end
					if pielSet[foto] and (presetPiel or foto == original[ruta]) then
						if presetPiel then foto:applyDevelopPreset(presetPiel, _PLUGIN) end -- un ajuste suma su mascara
						listas.piel[#listas.piel + 1] = foto
					end
					if rescata[foto] then -- recorte a la cara (en lugar del encuadre automatico)
						local base = p.revelar and a and E.exposicionValida(a.Exposure2012)
						if not base then base = E.exposicionValida(datos[ruta].ds and datos[ruta].ds.Exposure2012) end
						local lista = rescates[ruta]
						foto:applyDevelopSettings(Rescate.ajustes(lista[1], base), 'La imagen dentro de la imagen')
						foto:setRawMetadata('pickStatus', 0)
						listas.rescate[#listas.rescate + 1] = foto
						for k = 2, #lista do
							copiasPendientes[#copiasPendientes + 1] = { foto = foto, k = k, r = lista[k], base = base }
						end
					elseif esByN[ruta] and foto == original[ruta] then
						local exp = p.revelar and a and E.exposicionValida(a.Exposure2012)
						if not exp then exp = E.exposicionValida(datos[ruta].ds and datos[ruta].ds.Exposure2012) end
						Encuadre.aplicarByN(foto, presetByN, exp)
						listas.byn[#listas.byn + 1] = foto
					end
					if p.encuadrar and recorte[ruta] and not rescata[foto] then -- al final, para que ningun preset lo pise
						foto:applyDevelopSettings(recorte[ruta], 'Encuadre automático')
						listas.encuadre[#listas.encuadre + 1] = foto
					end
				end
				hechasAplicar = hechasAplicar + 1
				avanceAplicar()
			end
		end
		for _, foto in ipairs(estrellas) do
			foto:setRawMetadata('rating', 3)
			listas.estrellas[#listas.estrellas + 1] = foto
		end
		if #cineFotos > 0 then
			local col = catalogo:createCollection(CineNucleo.COLECCION, nil, true)
			if col then col:addPhotos(cineFotos) end
		end
		for nombre, lista in pairs { [COL_RECHAZADAS] = listas.rechazadas, [COL_DUDOSAS] = listas.dudosas, [COL_OJOS] = listas.ojos, [COL_MEJORES] = listas.estrellas,
				[COL_ENCUADRE] = listas.encuadre, [COL_BYN] = listas.byn, [Rescate.COLECCION] = listas.rescate, [Piel.COLECCION] = listas.piel, [Mascaras.COLECCION] = listas.luz } do
			if #lista > 0 then
				local col = E.coleccion(catalogo, nombre)
				if col then col:addPhotos(lista) end
			end
		end
		hechasAplicar = totalAplicar
		avanceAplicar()
	end
	-- si Lightroom esta ocupado y no deja escribir, se espera y se reintenta en lugar de tirar todo el analisis
	-- (Pablo 2026-12-12, Glorias del Kantry: a los 5 minutos se cancelaba sola con "no se cambio nada").
	-- Si nunca llego a escribir, el cuerpo no corrio, asi que reintentar es seguro. Solo se corta si tocas Cancelar.
	local estado
	while true do
		estado = catalogo:withWriteAccessDo(TITULO, cuerpoAplicar, { timeout = 60 })
		if estado ~= 'aborted' or progreso2:isCanceled() then break end
		progreso2:setCaption('Lightroom está ocupado: esperando para poder escribir (no toques nada)')
		LrTasks.sleep(2)
	end
	progreso2:done()
	if estado == 'aborted' then
		LrDialogs.message(TITULO, 'Lightroom no dejó escribir en el catálogo (estaba ocupado). No se cambió nada; probá de nuevo.', nil, 'critical')
		return
	end

	-- 2 (segunda pasada): balance de blancos por la piel de las caras
	local balanceadas, problemaBalance = 0, nil
	if Comun.BALANCE_AUTO and not Comun.MODELO_PONE_BALANCE and #paraBalance > 0 then
		local progresoAuto = Ganchos.progresoScope { title = TITULO, functionContext = context }
		progresoAuto:setCaption('Balance automático: abriendo Revelar')
		local okA, nA = LrTasks.pcall(balanceAutomatico, catalogo, paraBalance, progresoAuto)
		progresoAuto:done()
		if not okA then problemaBalance = 'balance automático: ' .. tostring(nA) end
	end
	if Comun.BALANCE_POR_PIEL and not Comun.MODELO_PONE_BALANCE and #paraBalance > 0 and Comun.intensidad(prefs) > 0 then
		local progresoPiel = Ganchos.progresoScope { title = TITULO, functionContext = context }
		progresoPiel:setCaption('Balance por la piel: preparando')
		progresoPiel:setIndeterminate()
		local ok, n, p2 = LrTasks.pcall(balancePorPiel, context, catalogo, prefs, paraBalance, progresoPiel)
		progresoPiel:done()
		if ok then balanceadas, problemaBalance = n or 0, p2 or problemaBalance else problemaBalance = tostring(n) end
	end
	-- 2 (tercera pasada): luz LED. La piel que quedo azul, verde o magenta se corrige con el balance de toda la foto
	if Comun.BALANCE_LED and not Comun.MODELO_PONE_BALANCE and #paraBalance > 0 and Comun.intensidad(prefs) > 0 then
		local progresoLed = Ganchos.progresoScope { title = TITULO, functionContext = context }
		progresoLed:setCaption('Balance LED: preparando')
		local ok, n, p3 = LrTasks.pcall(BalanceLed.corregir, catalogo, prefs, paraBalance, progresoLed)
		progresoLed:done()
		if ok then balanceadas = balanceadas + (n or 0); problemaBalance = p3 or problemaBalance
		else problemaBalance = 'balance LED: ' .. tostring(n) end
	end

	-- anotar lo que After RAW dejo en cada foto editada (despues del balance por la piel)
	if #editadasFotos > 0 then LrTasks.pcall(Correcciones.registrar, catalogo, editadasFotos, jpgDe) end

	-- 5 (segunda parte): copias virtuales para la segunda o tercera cara nitida de una foto. Se crean de la
	-- original ya editada y recortada, y despues se les pone su propio recorte.
	local copias, fallidas = {}, 0
	if #copiasPendientes > 0 then
		Rescate.prepararVista()
		local progreso3 = Ganchos.progresoScope { title = TITULO, functionContext = context }
		for i, c in ipairs(copiasPendientes) do
			if progreso3:isCanceled() then break end
			progreso3:setCaption(string.format('Creando copia virtual %d de %d', i, #copiasPendientes))
			local copia = Rescate.copiaVirtual(catalogo, c.foto, 'Rescate ' .. c.k)
			if copia then copias[#copias + 1] = { foto = copia, r = c.r, base = c.base } else fallidas = fallidas + 1 end
			progreso3:setPortionComplete(i, #copiasPendientes)
		end
		progreso3:done()
		if #copias > 0 then
			catalogo:withWriteAccessDo(TITULO .. ': copias virtuales', function()
				local fotos = {}
				for _, c in ipairs(copias) do
					c.foto:applyDevelopSettings(Rescate.ajustes(c.r, c.base), 'La imagen dentro de la imagen')
					c.foto:setRawMetadata('pickStatus', 0)
					fotos[#fotos + 1] = c.foto
				end
				local col = E.coleccion(catalogo, Rescate.COLECCION)
				if col then col:addPhotos(fotos) end
			end, { timeout = 120 })
		end
	end

	-- las mascaras IA, lo ultimo que se escribe (ver mascarasPendientes)
	if #mascarasPendientes > 0 then
		catalogo:withWriteAccessDo(TITULO .. ': máscaras', function()
			for _, m in ipairs(mascarasPendientes) do
				pcall(function() m.foto:applyDevelopSettings(m.ajustes, 'After RAW: máscaras') end)
			end
		end, { timeout = 300 })
	end

	if soloRechazar then
		LrDialogs.showBezel(string.format('%d rechazadas, %d dudosas para revisar', #listas.rechazadas, #listas.dudosas))
		return { rechazadas = #listas.rechazadas, dudosas = #listas.dudosas }
	end
	local msg = string.format('%d rechazadas, %d editadas, %d B&N, %d encuadradas, %d rescatadas (+%d copias)',
		#listas.rechazadas, editadas, #listas.byn, #listas.encuadre, #listas.rescate, #copias)
	if #listas.piel > 0 then msg = msg .. string.format(', %d con piel suave', #listas.piel) end
	if #listas.luz > 0 then msg = msg .. string.format(', %d con máscaras de sujeto o cielo', #listas.luz) end
	if balanceadas > 0 then msg = msg .. string.format(', %d con balance por la piel', balanceadas) end
	if problemaBalance then
		LrDialogs.message(TITULO, 'No se pudo ajustar el balance por la piel (quedó el de tu ajuste final):\n\n'
			.. string.sub(problemaBalance, 1, 600), 'warning')
	end
	if fallidas > 0 then
		LrDialogs.message(TITULO, msg .. '.\n\n' .. fallidas .. ' copias virtuales no se pudieron crear (las originales sí quedaron recortadas).'
			.. (Rescate.ultimoError and ('\n\nError de Lightroom: ' .. Rescate.ultimoError) or ''), 'warning')
	else
		LrDialogs.showBezel(msg)
	end
	-- conteos para la pestaña "Progreso" de la ventana (Ventana.lua); los comandos sueltos lo ignoran
	return { rechazadas = #listas.rechazadas, dudosas = #listas.dudosas, editadas = editadas, byn = #listas.byn,
		encuadradas = #listas.encuadre, rescatadas = #listas.rescate, copias = #copias, fallidas = fallidas, piel = #listas.piel, luz = #listas.luz }
end

return todo
