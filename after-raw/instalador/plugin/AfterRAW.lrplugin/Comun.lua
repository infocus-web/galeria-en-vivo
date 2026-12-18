-- Lo que comparten editar, aprender y el Gestor de plugins: donde estan los .py, donde se guarda
-- lo aprendido y como se llama a Python.
local LrApplication = import 'LrApplication'
local LrFileUtils = import 'LrFileUtils'
local LrPathUtils = import 'LrPathUtils'
local LrTasks = import 'LrTasks'

local Comun = {}

Comun.NOMBRE = 'After RAW'
-- La versión sale de un solo lugar: VERSION de Info.lua (la misma que usa el instalador, preparar.ps1).
-- Antes estaba repetida aca y quedo en 1.15 con Info.lua en 1.16: el aviso de version nueva comparaba mal.
-- Si no se puede leer queda { 0, 0 } y el aviso de version no se muestra.
local function versionDeInfo()
	local ok, texto = pcall(LrFileUtils.readFile, LrPathUtils.child(_PLUGIN.path, 'Info.lua'))
	local mayor, menor = (ok and texto or ''):match('major%s*=%s*(%d+)%s*,%s*minor%s*=%s*(%d+)')
	if not mayor then return { 0, 0 } end
	return { tonumber(mayor), tonumber(menor) }
end
Comun.VERSION = versionDeInfo()
Comun.FORMATOS = { RAW = true, DNG = true }
-- Editar tambien acepta JPG (exposicion y tono; el WB de un JPG ya viene aplicado y se deja como esta).
-- Aprender sigue solo con RAW: en un JPG la Temperatura no esta en Kelvin.
Comun.FORMATOS_EDITAR = { RAW = true, DNG = true, JPG = true }
-- El balance de blancos del modelo (aprendido de Aftershoot JANOS) sale muy calido y magenta: en la prueba
-- de Cintia y Alex (2026-12-10) ponia 5600-6750 K / +12..+34 y Pablo lo llevaba a ~4650 K / +5. Mientras sea
-- false el modelo solo pone exposicion y tono; el balance queda como estaba o lo pone el Ajuste final.
Comun.MODELO_PONE_BALANCE = false
-- En su lugar, Todo en un clic hace una segunda pasada: exporta JPG chicos ya revelados, mide la piel de las
-- caras (piel_balance.py) y pone, por escena, la temperatura que deja la piel como en las ediciones de Pablo
-- 2023-2025. false = no se hace (el balance queda el del Ajuste final).
Comun.BALANCE_POR_PIEL = true
-- Balance automatico por foto (Pablo 2026-12-11, "que analice cada foto y coloque el balance correcto"): despues
-- del Ajuste final, cada RAW queda con el balance "Autom." de Lightroom (temperatura y matiz), asi un balance fijo
-- del ajuste no tiñe de verde las fotos con tubos fluorescentes. Despues la piel solo afina la temperatura de cada
-- foto (sin aplanar la escena) y el matiz queda el del automatico. false = el balance queda el del Ajuste final.
Comun.BALANCE_AUTO = true
-- cuanto del cambio del automatico se usa (Pablo 2026-12-11: "un 25% menos de la correccion"). 1 = el automatico entero.
Comun.BALANCE_AUTO_FUERZA = 0.75
-- Tope cerca de la camara (Pablo 2026-12-16, Book Gianella JPH01572: camara 5600, automatico 6110, el 5170). En
-- luz normal el automatico se equivoca para cualquier lado y Pablo queda cerca del "Como se tomo" (4050/4100,
-- 4940/4850). Si el automatico mueve menos de BALANCE_AUTO_LED_MIRED, el cambio se limita a
-- BALANCE_AUTO_TOPE_MIRED (mired) y BALANCE_AUTO_TOPE_TINTE (puntos); si mueve mas es una luz de color (LED,
-- tubos, tungsteno) y va el automatico como antes.
Comun.BALANCE_AUTO_TOPE_MIRED = 8
Comun.BALANCE_AUTO_TOPE_TINTE = 5
Comun.BALANCE_AUTO_LED_MIRED = 30
-- Hacia lo frio, nunca mas de BALANCE_AUTO_TOPE_FRIO_MIRED aunque sea una luz de color (Pablo 2026-12-17, Corporativo
-- Pilar con pantallas LED azules: la camara 5200 K, el automatico 3210 K, "ME PONE TODAS LAS FOTOS AZULES").
-- Lo calido de mas lo sigue arreglando la piel despues.
Comun.BALANCE_AUTO_TOPE_FRIO_MIRED = 25
-- Balance LED (Pablo 2026-12-18, eligio corregir con el balance de toda la foto): despues del balance por la piel,
-- las fotos con la piel azul, verde o magenta (luz LED) se corrigen con Temperatura y Matiz, midiendo de nuevo
-- despues de cada cambio (BalanceLed.lua, piel_led.py). false = no se hace.
Comun.BALANCE_LED = true

-- Intensidad (Mi estilo, Pablo 2026-12-10): cuanto del cambio de After RAW se aplica en Todo en un clic.
-- 100 = todo; 50 = la mitad del camino entre como estaba la foto y lo que calculo el modelo (exposicion y tono)
-- y la mitad de la correccion del balance por la piel; 0 = la foto queda como estaba y solo entra el Ajuste final.
function Comun.intensidad(prefs)
	local v = tonumber(prefs and prefs.intensidad) or 100
	return math.max(0, math.min(100, v)) / 100
end

local EMPIEZA_EN_CERO = { Exposure2012 = true, Contrast2012 = true, Highlights2012 = true, Shadows2012 = true,
	Whites2012 = true, Blacks2012 = true }
-- a: ajustes del modelo (se cambian en el lugar); antes: getDevelopSettings de la foto antes de editar
function Comun.mezclarIntensidad(a, antes, k)
	if not a or k >= 1 then return a end
	antes = antes or {}
	for clave, v in pairs(a) do
		if type(v) == 'number' then
			-- 2026-12-13: los de tono parten SIEMPRE de 0, no de lo que tenia la foto. Desde lo que tenia, cada corrida
			-- se acercaba otro 45% al modelo y se acumulaba (abanderada de Pablo: altas luces -31, -48, -57, -62 y
			-- sombras 21, 33, 39, 43 en cuatro corridas: cada vez mas plana y clara). Asi volver a correr da lo mismo.
			local b = tonumber(antes[clave])
			if EMPIEZA_EN_CERO[clave] then b = 0 end
			if b then
				local m = b + k * (v - b)
				a[clave] = clave == 'Exposure2012' and math.floor(m * 100 + 0.5) / 100 or math.floor(m + 0.5)
			end
		end
	end
	return a
end

-- instalado con el instalador: los .py y el modelo viajan dentro del plugin; en el proyecto: al lado
function Comun.script(nombre)
	local ruta = LrPathUtils.child(_PLUGIN.path, nombre)
	if not LrFileUtils.exists(ruta) then
		ruta = LrPathUtils.child(LrPathUtils.parent(_PLUGIN.path), nombre)
	end
	return ruta
end

-- Lo aprendido queda fuera del plugin, para que reinstalar o actualizar no lo borre:
-- Windows %APPDATA%\AfterRAW\aprendido, Mac ~/Library/Application Support/AfterRAW/aprendido
-- (si solo existe la carpeta vieja EditarComoJanos, se sigue usando esa para no perder lo aprendido)
function Comun.carpetaAprendido()
	local ok, base = pcall(LrPathUtils.getStandardFilePath, 'appData')
	if not ok or not base or base == '' then base = LrPathUtils.getStandardFilePath('home') end
	local nueva = LrPathUtils.child(LrPathUtils.child(base, 'AfterRAW'), 'aprendido')
	local vieja = LrPathUtils.child(LrPathUtils.child(base, 'EditarComoJanos'), 'aprendido')
	if not LrFileUtils.exists(nueva) and LrFileUtils.exists(vieja) then return vieja end
	return nueva
end

function Comun.leerArchivo(ruta, maximo)
	local fh = io.open(ruta, 'r')
	if not fh then return '' end
	local texto = fh:read('*a') or ''
	fh:close()
	if maximo and #texto > maximo then texto = '...' .. string.sub(texto, -maximo) end
	return texto
end

-- archivo temporal unico (sin extension) para listas y salidas de Python
function Comun.temporal(prefijo)
	return LrPathUtils.child(LrPathUtils.getStandardFilePath('temp'),
		string.format('%s_%d_%d', prefijo, os.time(), math.random(100000)))
end

-- Corre Python con los argumentos dados. Devuelve el codigo de salida y lo que escribio (stdout + stderr).
-- Tiene que llamarse desde una tarea (LrTasks).
function Comun.python(prefs, argumentos)
	-- -X utf8: Python lee y escribe en UTF-8 como Lightroom (si no, en Windows los acentos salen rotos)
	local partes = { '"' .. prefs.python .. '"', '-X', 'utf8' }
	-- el Python que trae el plugin usa solo sus paquetes (-s: ignora los de %APPDATA%\Python del usuario,
	-- de donde vino el cierre de cv2.pyd)
	if prefs.python:sub(1, #_PLUGIN.path):lower() == _PLUGIN.path:lower() then table.insert(partes, 2, '-s') end
	for _, a in ipairs(argumentos) do partes[#partes + 1] = '"' .. a .. '"' end
	local log = Comun.temporal('after_raw_log') .. '.txt'
	local cmd = table.concat(partes, ' ') .. ' > "' .. log .. '" 2>&1'
	if WIN_ENV then cmd = '"' .. cmd .. '"' end -- cmd.exe saca las comillas de afuera
	local codigo = LrTasks.execute(cmd)
	local texto = Comun.leerArchivo(log)
	LrFileUtils.delete(log)
	return codigo, texto
end

-- busca en la salida de Python una linea "CLAVE<tab>valor<tab>..." y devuelve los valores
function Comun.linea(texto, clave)
	for linea in string.gmatch(texto .. '\n', '([^\r\n]*)\r?\n') do
		if string.sub(linea, 1, #clave + 1) == clave .. '\t' then
			local campos = {}
			for campo in string.gmatch(string.sub(linea, #clave + 2), '[^\t]+') do campos[#campos + 1] = campo end
			return campos
		end
	end
	return nil
end

-- todas las lineas que empiezan con clave, con los campos vacios incluidos (Comun.linea los saltea)
function Comun.lineas(texto, clave)
	local todas = {}
	for linea in string.gmatch((texto or '') .. '\n', '([^\r\n]*)\r?\n') do
		if string.sub(linea, 1, #clave + 1) == clave .. '\t' then
			local campos = {}
			for campo in string.gmatch(string.sub(linea, #clave + 2) .. '\t', '([^\t]*)\t') do campos[#campos + 1] = campo end
			todas[#todas + 1] = campos
		end
	end
	return todas
end

-- lo que se le pasa a predecir.py en --perfil: un estilo compartido viaja como "estilo:<id>"
function Comun.perfilArg(prefs)
	if prefs.perfil == 'comunidad' then
		if prefs.estiloId and prefs.estiloId ~= '' and Comun.remoto() then return 'estilo:' .. prefs.estiloId end
		return prefs.perfilBase or 'janos4'
	end
	return prefs.perfil
end

-- perfil de fabrica (janos4 / graicard) contra el que se compara lo aprendido
function Comun.esDeFabrica(perfil)
	return perfil == 'janos4' or perfil == 'graicard'
end

-- modo servidor: con servidor.json junto al plugin, lo aprendido y los modelos viven en el servidor
-- (remoto.py); en la PC queda la sesion (cuenta.json) y una copia de resumen.txt y eventos.txt
function Comun.remoto()
	return LrFileUtils.exists(Comun.script('servidor.json')) and true or false
end

function Comun.conSesion()
	return LrFileUtils.exists(LrPathUtils.child(Comun.carpetaAprendido(), 'cuenta.json')) and true or false
end

-- mensaje para el usuario a partir de la salida de Python: la linea "ERROR<tab>..." si la hay
function Comun.problema(salida, titulo)
	local e = Comun.linea(salida or '', 'ERROR')
	if e and e[1] then return e[1] end
	return (titulo or 'Falló Python') .. ':\n\n' .. string.sub(salida or '', -1500)
end

function Comun.resumen()
	if Comun.remoto() and not Comun.conSesion() then
		return 'Iniciá sesión en "Tu cuenta" (arriba) para usar el plugin y lo que aprendió de tus ediciones.'
	end
	local texto = Comun.leerArchivo(LrPathUtils.child(Comun.carpetaAprendido(), 'resumen.txt'))
	texto = texto:gsub('%s+$', '')
	if texto == '' then
		return 'Todavía no aprendió de ningún evento. Seleccioná las fotos de un evento que ya editaste '
			.. 'y usá Archivo > Extras de plugin > Aprender de este evento.'
	end
	return texto
end

-- nombres de los eventos aprendidos (un .csv por evento en la carpeta eventos; en modo servidor,
-- una linea "evento<tab>fotos" por evento en eventos.txt)
function Comun.eventos()
	local lista = {}
	if Comun.remoto() then
		local texto = Comun.conSesion() and Comun.leerArchivo(LrPathUtils.child(Comun.carpetaAprendido(), 'eventos.txt')) or ''
		for linea in string.gmatch(texto, '([^\r\n]+)') do
			lista[#lista + 1] = string.match(linea, '^([^\t]+)')
		end
		return lista
	end
	local carpeta = LrPathUtils.child(Comun.carpetaAprendido(), 'eventos')
	if LrFileUtils.exists(carpeta) then
		for archivo in LrFileUtils.files(carpeta) do
			if LrPathUtils.extension(archivo) == 'csv' then
				lista[#lista + 1] = LrPathUtils.removeExtension(LrPathUtils.leafName(archivo))
			end
		end
	end
	table.sort(lista)
	return lista
end

-- El retoque final que trae After RAW (lo instala el instalador). Es opcional: se elige en «Ajuste final».
Comun.PRESET_RETOQUE = 'Retoque AfterRAW Final'
-- "Estilo cine" como ajuste final: no es un preset de Lightroom, lo aplica CineNucleo.lua
Comun.AJUSTE_CINE = ':estilo-cine'

-- nombre para mostrar del ajuste final guardado en prefs.preset
function Comun.nombreAjuste(valor)
	if valor == nil or valor == '' then return 'ninguno' end
	if valor == Comun.AJUSTE_CINE then return 'Estilo cine' end
	return valor
end

-- Ajustes preestablecidos de Revelado del usuario, para elegir cuál aplicar encima (o ninguno).
function Comun.opcionesPreset(actual)
	local items = { { title = 'Ninguno (solo After RAW)', value = '' },
		{ title = 'After RAW › ' .. Comun.PRESET_RETOQUE, value = Comun.PRESET_RETOQUE },
		{ title = 'After RAW › Estilo cine', value = Comun.AJUSTE_CINE } }
	local vistos = { [''] = true, [Comun.PRESET_RETOQUE] = true, [Comun.AJUSTE_CINE] = true }
	local ok = pcall(function()
		for _, carpeta in ipairs(LrApplication.developPresetFolders()) do
			for _, preset in ipairs(carpeta:getDevelopPresets()) do
				local nombre = preset:getName()
				if nombre and not vistos[nombre] then
					vistos[nombre] = true
					items[#items + 1] = { title = 'Mis ajustes › ' .. nombre, value = nombre }
				end
			end
		end
	end)
	for _, nombre in ipairs(Comun.estilosCopiados()) do
		if not vistos[nombre] then
			vistos[nombre] = true
			items[#items + 1] = { title = 'Copiados de una foto › ' .. nombre, value = nombre }
		end
	end
	if actual and not vistos[actual] then
		items[#items + 1] = { title = actual .. ' (no está en tu Lightroom)', value = actual }
	end
	return items, ok
end

-- ---------------------------------------------------------------- estilos copiados de una foto

-- donde Lightroom (y Camera Raw) guardan los ajustes preestablecidos del usuario
function Comun.carpetaCameraRaw()
	return LrPathUtils.child(LrPathUtils.child(LrPathUtils.child(LrPathUtils.getStandardFilePath('appData'),
		'Adobe'), 'CameraRaw'), 'Settings')
end

-- copia de los ajustes de cada estilo copiado, para usarlos antes de reiniciar Lightroom
function Comun.carpetaEstilosCopiados()
	return LrPathUtils.child(LrPathUtils.parent(Comun.carpetaAprendido()), 'estilos-copiados')
end

-- nombres de los estilos copiados guardados
function Comun.estilosCopiados()
	local nombres = {}
	local carpeta = Comun.carpetaEstilosCopiados()
	if LrFileUtils.exists(carpeta) then
		for ruta in LrFileUtils.files(carpeta) do
			if LrPathUtils.extension(ruta):lower() == 'txt' then
				nombres[#nombres + 1] = LrPathUtils.removeExtension(LrPathUtils.leafName(ruta))
			end
		end
	end
	table.sort(nombres)
	return nombres
end

-- ajustes de un estilo copiado (tabla para applyDevelopSettings) o nil
function Comun.leerEstiloCopiado(nombre)
	local texto = Comun.leerArchivo(LrPathUtils.child(Comun.carpetaEstilosCopiados(), nombre .. '.txt'))
	if texto == '' then return nil end
	local a = {}
	for clave, valor in texto:gmatch('([%w]+)\t([^\r\n]*)') do
		if clave == 'ToneCurvePV2012' then
			local puntos = {}
			for n in valor:gmatch('[-%d%.]+') do puntos[#puntos + 1] = tonumber(n) end
			a[clave] = puntos
		elseif tonumber(valor) then
			a[clave] = tonumber(valor)
		else
			a[clave] = valor
		end
	end
	return next(a) and a or nil
end

-- El ajuste final elegido, listo para aplicar: devuelve function(foto) o nil si no existe.
-- Busca primero un ajuste preestablecido de Lightroom con ese nombre y, si no, un estilo copiado de una foto
-- (los copiados recien hechos todavia no aparecen en Lightroom hasta reiniciarlo).
function Comun.ajusteFinal(nombre)
	if not nombre or nombre == '' then return nil end
	local preset
	pcall(function()
		for _, carpeta in ipairs(LrApplication.developPresetFolders()) do
			for _, p in ipairs(carpeta:getDevelopPresets()) do
				if p:getName() == nombre then preset = p return end
			end
			if preset then return end
		end
	end)
	if preset then
		return function(foto) foto:applyDevelopPreset(preset, _PLUGIN) end
	end
	local a = Comun.leerEstiloCopiado(nombre)
	if a then
		return function(foto) foto:applyDevelopSettings(a, nombre) end
	end
	return nil
end


-- (lo usa la ventana gris, Ventana.lua)
-- Casilla "Aplicar el Retoque AfterRAW Final": queda sincronizada con el menú del ajuste final.
-- casilla: objeto y clave del checkbox; valor: objeto y clave del menú (nombre del preset o '').
function Comun.enlazarRetoque(objCasilla, claveCasilla, objValor, claveValor)
	objCasilla[claveCasilla] = (objValor[claveValor] == Comun.PRESET_RETOQUE)
	objCasilla:addObserver(claveCasilla, function()
		if objCasilla[claveCasilla] then
			objValor[claveValor] = Comun.PRESET_RETOQUE
		elseif objValor[claveValor] == Comun.PRESET_RETOQUE then
			objValor[claveValor] = ''
		end
	end)
	objValor:addObserver(claveValor, function()
		local si = (objValor[claveValor] == Comun.PRESET_RETOQUE)
		if objCasilla[claveCasilla] ~= si then objCasilla[claveCasilla] = si end
	end)
end

return Comun
