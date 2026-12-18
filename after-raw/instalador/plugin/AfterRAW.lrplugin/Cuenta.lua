--[[ Iniciar sesion o crear la cuenta de After RAW.
Lo usan el panel del Gestor de plugins (Ajustes.lua) y los comandos que necesitan el servidor: si falta la
sesion, en lugar de mandar a buscar el panel, se abre esta ventana ahi mismo.
El email y la contraseña viajan a Python (remoto.py) en un archivo temporal que se borra enseguida.
]]
local LrBinding = import 'LrBinding'
local LrColor = import 'LrColor'
local LrDialogs = import 'LrDialogs'
local LrFileUtils = import 'LrFileUtils'
local LrFunctionContext = import 'LrFunctionContext'
local LrHttp = import 'LrHttp'
local LrPathUtils = import 'LrPathUtils'
local LrTasks = import 'LrTasks'
local LrView = import 'LrView'

local cargarPrefs = require 'Config'
local Comun = require 'Comun'

local Cuenta = {}
local TITULO = 'Tu cuenta de After RAW'

-- corre remoto.py iniciar|crear; devuelve la salida de Python y, si salio mal, el mensaje para el usuario
function Cuenta.entrar(email, clave, accionPython)
	LrFileUtils.createAllDirectories(Comun.carpetaAprendido())
	local archivo = Comun.temporal('after_raw_c') .. '.txt'
	local fh = assert(io.open(archivo, 'w'))
	fh:write(email, '\n', clave)
	fh:close()
	local _, salida = Comun.python(cargarPrefs(), { Comun.script('remoto.py'), accionPython, Comun.carpetaAprendido(), archivo })
	LrFileUtils.delete(archivo)
	local creada = Comun.linea(salida, 'CREADA')
	if Comun.linea(salida, 'EQUIPOS') then
		if not Cuenta.elegirEquipo(salida) then
			Comun.python(cargarPrefs(), { Comun.script('remoto.py'), 'cerrar', Comun.carpetaAprendido() })
			return salida, 'Tu cuenta ya se usa en otras computadoras. Para entrar en esta, cerrá la sesión en una de ellas.'
		end
		_, salida = Comun.python(cargarPrefs(), { Comun.script('remoto.py'), 'estado', Comun.carpetaAprendido() })
	end
	if Comun.linea(salida, 'ERROR') then return salida, Comun.problema(salida) end
	if creada and creada[1] == 'confirmar' then
		return salida, nil, 'Te mandamos un email a ' .. email .. ' para confirmar la cuenta. '
			.. 'Abrilo (fijate en spam), tocá el enlace y después iniciá sesión.'
	end
	if not Comun.linea(salida, 'CUENTA') then return salida, Comun.problema(salida) end
	return salida
end

-- La cuenta se usa en 2 computadoras como mucho. Si esta es la tercera, Python imprime EQUIPOS y una linea
-- EQUIPO<tab>id<tab>nombre<tab>ultimo uso por cada una: se muestra la lista para cerrar la sesion en una.
-- Devuelve true si libero una (hay que volver a probar), false si cancelo o fallo.
function Cuenta.elegirEquipo(salida)
	local cabeza = Comun.linea(salida or '', 'EQUIPOS')
	if not cabeza then return false end
	local equipos = Comun.lineas(salida, 'EQUIPO')
	if #equipos == 0 then return false end
	local elegido
	LrFunctionContext.callWithContext('equipos', function(context)
		local f = LrView.osFactory()
		local p = LrBinding.makePropertyTable(context)
		p.equipo = equipos[1][1]
		local filas = {
			bind_to_object = p, spacing = f:control_spacing(),
			f:static_text {
				title = 'Tu cuenta ya se usa en ' .. (cabeza[1] or '2') .. ' computadoras',
				font = '<system/bold>',
			},
			f:static_text {
				title = 'Cada cuenta de After RAW se puede usar en ' .. (cabeza[1] or '2') .. ' computadoras. '
					.. 'Para usarla en esta, elegí en cuál cerrar la sesión. Lo aprendido y tus ajustes no se pierden.',
				width_in_chars = 50, height_in_lines = 3,
			},
		}
		for _, e in ipairs(equipos) do
			filas[#filas + 1] = f:radio_button {
				title = (e[2] ~= '' and e[2] or 'Computadora') .. '   (la usaste por última vez el ' .. (e[3] or '-') .. ')',
				value = LrView.bind 'equipo', checked_value = e[1],
			}
		end
		local r = LrDialogs.presentModalDialog {
			title = TITULO, contents = f:column(filas),
			actionVerb = 'Cerrar sesión en esa y seguir', cancelVerb = 'Cancelar',
		}
		if r == 'ok' then elegido = p.equipo end
	end)
	if not elegido then return false end
	local _, r = Comun.python(cargarPrefs(), { Comun.script('remoto.py'), 'liberar', Comun.carpetaAprendido(), elegido })
	if not (r or ''):find('LIBERADO', 1, true) then
		LrDialogs.message('After RAW', Comun.problema(r, 'No se pudo cerrar la sesión en esa computadora'), 'critical')
		return false
	end
	LrDialogs.showBezel('Listo: se cerró la sesión en esa computadora')
	return true
end

-- el texto de Python dice que falta la sesion o que se vencio
function Cuenta.faltaSesion(texto)
	texto = texto or ''
	return texto:find('iniciar sesi', 1, true) ~= nil or texto:find('SIN_SESION', 1, true) ~= nil
end

local function limpio(t) return ((t or ''):gsub('^%s+', ''):gsub('%s+$', '')) end

-- aviso grande despues de crear la cuenta: hay que confirmar el email antes de entrar
local function avisoCorreo(email)
	LrDialogs.message('Revisá tu correo para activar la cuenta',
		'Te mandamos un email a:\n\n      ' .. email .. '\n\n'
		.. '1. Abrí ese email (si no aparece, buscalo en Spam o Promociones).\n'
		.. '2. Tocá el enlace para confirmar la cuenta.\n'
		.. '3. Volvé acá e iniciá sesión con tu email y tu contraseña.\n\n'
		.. 'Hasta que no confirmes el email, la cuenta no se puede usar.', 'info')
end

-- una ventana para entrar ('entrar') o para crear la cuenta ('crear'). Devuelve 'listo', 'cambiar' o nil (cancelo)
local function ventana(context, modo, p)
	local f = LrView.osFactory()
	local share = LrView.share
	local crear = modo == 'crear'
	local filas = {
		bind_to_object = p, spacing = f:control_spacing(),
		f:static_text {
			title = crear and 'Crear una cuenta nueva' or 'Iniciar sesión',
			font = '<system/bold>',
		},
		f:static_text {
			title = crear and 'Elegí tu email y una contraseña nueva. Los primeros 7 días son gratis.'
				or 'Entrá con el email y la contraseña de tu cuenta de After RAW.',
			width_in_chars = 50, height_in_lines = 2,
		},
		f:row {
			f:static_text { title = 'Email:', width = share 'etiqueta', alignment = 'right' },
			f:edit_field { value = LrView.bind 'email', width_in_chars = 30, immediate = true },
		},
		f:row {
			f:static_text { title = crear and 'Contraseña nueva:' or 'Contraseña:', width = share 'etiqueta', alignment = 'right' },
			f:password_field { value = LrView.bind 'clave', width_in_chars = 30, immediate = true },
		},
	}
	if crear then
		filas[#filas + 1] = f:row {
			f:static_text { title = 'Repetí la contraseña:', width = share 'etiqueta', alignment = 'right' },
			f:password_field { value = LrView.bind 'clave2', width_in_chars = 30, immediate = true },
		}
	end
	filas[#filas + 1] = f:static_text {
		title = LrView.bind 'mensaje', width_in_chars = 50, height_in_lines = 3, font = '<system/bold>',
		text_color = LrColor(0.75, 0.1, 0.1),
	}
	local contenido = f:column(filas)
	while true do
		p.mensaje = p.mensaje or ''
		local r = LrDialogs.presentModalDialog {
			title = TITULO, contents = contenido,
			actionVerb = crear and 'Crear cuenta' or 'Iniciar sesión',
			otherVerb = crear and 'Ya tengo cuenta' or 'No tengo cuenta',
			cancelVerb = 'Cancelar',
		}
		if r == 'cancel' then return nil end
		if r == 'other' then p.mensaje = ''; p.clave, p.clave2 = '', ''; return 'cambiar' end
		local email, clave = limpio(p.email), p.clave or ''
		if email == '' or clave == '' then
			p.mensaje = 'Completá el email y la contraseña.'
		elseif crear and #clave < 8 then
			p.mensaje = 'La contraseña tiene que tener al menos 8 caracteres.'
		elseif crear and clave ~= (p.clave2 or '') then
			p.mensaje = 'Las dos contraseñas no coinciden. Escribilas de nuevo.'
			p.clave, p.clave2 = '', ''
		else
			local _, problema, aviso = Cuenta.entrar(email, clave, crear and 'crear' or 'iniciar')
			p.clave, p.clave2 = '', ''
			if aviso then
				avisoCorreo(email)
				p.mensaje = ''
				return 'confirmar'
			elseif problema then
				p.mensaje = string.sub(problema, 1, 300)
			else
				LrDialogs.showBezel(crear and 'Cuenta creada. ¡Bienvenido a After RAW!' or 'Sesión iniciada')
				return 'listo'
			end
		end
	end
end

-- entrar o crear la cuenta, en pantallas separadas; hay que llamarla desde una tarea (postAsyncTask).
-- motivo: texto del primer paso. modo: 'entrar' para ir directo a iniciar sesion. Devuelve true si quedo la sesion.
function Cuenta.pedir(motivo, modo)
	local avisar = modo == 'entrar' and motivo  -- el motivo va en rojo solo si es un aviso (ej. sesión vencida)
	if not modo then
		local r = LrDialogs.confirm(motivo or 'Para usar After RAW entrá con tu cuenta.',
			'¿Ya tenés una cuenta de After RAW?\n\nSi es la primera vez, creá una: los primeros 7 días son gratis.',
			'Ya tengo cuenta', 'Cancelar', 'Soy nuevo: crear cuenta')
		if r == 'cancel' then return false end
		modo = r == 'ok' and 'entrar' or 'crear'
	end
	local listo = false
	LrFunctionContext.callWithContext('cuenta', function(context)
		local p = LrBinding.makePropertyTable(context)
		p.email, p.clave, p.clave2, p.mensaje = '', '', '', ''
		if avisar then p.mensaje = motivo end
		while true do
			local r = ventana(context, modo, p)
			if r == 'listo' then listo = true return end
			if r == nil then return end
			if r == 'confirmar' then
				modo = 'entrar'
				p.mensaje = 'Cuando hayas confirmado el email, iniciá sesión acá.'
			else
				modo = modo == 'crear' and 'entrar' or 'crear'
			end
		end
	end)
	return listo
end

-- controla la licencia con la fecha del servidor (remoto.py licencia). Sin internet deja seguir 24 horas
-- desde el ultimo control, si el reloj de la PC no fue para atras. Devuelve true o false + mensaje.
function Cuenta.licencia()
	local _, salida = Comun.python(cargarPrefs(), { Comun.script('remoto.py'), 'licencia', Comun.carpetaAprendido() })
	if Comun.linea(salida, 'EQUIPOS') and Cuenta.elegirEquipo(salida) then
		_, salida = Comun.python(cargarPrefs(), { Comun.script('remoto.py'), 'licencia', Comun.carpetaAprendido() })
	end
	if Comun.linea(salida, 'LICENCIA') then return true end
	return false, Comun.problema(salida, 'No se pudo controlar tu licencia')
end

-- antes de cualquier comando del menu: sesion iniciada y licencia vigente (si no, avisa y no deja seguir)
-- Mira en afterraw.app si hay una versión nueva y, si la hay, ofrece instalarla.
-- alAbrir = true: al abrir Lightroom (pregunta cada vez que se abre, hasta que la instale).
-- Si no, al usar un comando: como mucho una vez por día. Nunca frena nada: sin internet, sigue de largo.
-- OJO: LrHttp.get y LrDialogs.confirm ceden el control (yield): envueltos en pcall comun fallan callados
-- ("attempt to yield across C-call boundary") y el aviso nunca salia (Pablo, 1.25, 14/12). Va LrTasks.pcall.
-- Cada control deja una linea en aviso-version.txt (carpeta de lo aprendido) para ver que paso.
local URL_VERSION = 'https://afterraw.app/after-raw/version.json'
local function anotar(texto)
	pcall(function()
		local fh = io.open(LrPathUtils.child(Comun.carpetaAprendido(), 'aviso-version.txt'), 'w')
		if fh then fh:write(os.date('%Y-%m-%d %H:%M:%S'), ' ', texto, '\n'); fh:close() end
	end)
end
function Cuenta.avisarVersion(alAbrir)
	local prefs = cargarPrefs()
	local ahora = os.time()
	if not alAbrir and prefs.versionControlada and ahora - prefs.versionControlada < 24 * 3600 then return end
	prefs.versionControlada = ahora
	local ok, cuerpo = LrTasks.pcall(LrHttp.get, URL_VERSION, nil, 8)
	if not ok or type(cuerpo) ~= 'string' then anotar('sin respuesta: ' .. tostring(cuerpo)); return end
	local mayor, menor = cuerpo:match('"version"%s*:%s*"(%d+)%.(%d+)')
	local descargar = cuerpo:match('"descargar"%s*:%s*"(https://[^"]+)"') or 'https://afterraw.app/listo'
	if not mayor then return end
	mayor, menor = tonumber(mayor), tonumber(menor)
	local v = Comun.VERSION
	if v[1] == 0 then return end -- no se pudo leer Info.lua: mejor no avisar que avisar de mas
	if mayor < v[1] or (mayor == v[1] and menor <= v[2]) then anotar('al dia: ' .. v[1] .. '.' .. v[2]); return end
	anotar('hay ' .. mayor .. '.' .. menor .. ', tiene ' .. v[1] .. '.' .. v[2])
	local r = LrDialogs.confirm('Hay una actualización de After RAW (' .. mayor .. '.' .. menor .. '). ¿Deseás instalarla?',
		'Tenés la ' .. v[1] .. '.' .. v[2] .. '. Con «Aceptar» se abre la página de descarga: bajá el instalador y abrilo. '
		.. 'Reemplaza al anterior y no perdés tu cuenta, lo aprendido ni tus ajustes. Después cerrá y abrí Lightroom.',
		'Aceptar', 'Después')
	if r == 'ok' then LrHttp.openUrlInBrowser(descargar) end
end

function Cuenta.asegurar()
	if not Comun.remoto() then return true end
	if not Comun.conSesion() then
		if not Cuenta.pedir('Para usar After RAW entrá con tu cuenta (o creala, con 7 días gratis).') then return false end
	end
	local ok, problema = Cuenta.licencia()
	if ok then
		LrTasks.pcall(Cuenta.avisarVersion)
		return true
	end
	if Cuenta.faltaSesion(problema) then
		if not Cuenta.pedir('Tu sesión venció. Entrá de nuevo con tu cuenta.', 'entrar') then return false end
		ok, problema = Cuenta.licencia()
		if ok then return true end
	end
	LrDialogs.message('After RAW', problema, nil, 'critical')
	return false
end

return Cuenta
