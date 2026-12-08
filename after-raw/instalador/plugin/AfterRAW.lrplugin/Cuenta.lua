--[[ Iniciar sesion o crear la cuenta de After RAW.
Lo usan el panel del Gestor de plugins (Ajustes.lua) y los comandos que necesitan el servidor: si falta la
sesion, en lugar de mandar a buscar el panel, se abre esta ventana ahi mismo.
El email y la contraseña viajan a Python (remoto.py) en un archivo temporal que se borra enseguida.
]]
local LrBinding = import 'LrBinding'
local LrDialogs = import 'LrDialogs'
local LrFileUtils = import 'LrFileUtils'
local LrFunctionContext = import 'LrFunctionContext'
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
	if Comun.linea(salida, 'ERROR') then return salida, Comun.problema(salida) end
	if creada and creada[1] == 'confirmar' then
		return salida, nil, 'Te mandamos un email a ' .. email .. ' para confirmar la cuenta. '
			.. 'Abrilo (fijate en spam), tocá el enlace y después iniciá sesión.'
	end
	if not Comun.linea(salida, 'CUENTA') then return salida, Comun.problema(salida) end
	return salida
end

-- el texto de Python dice que falta la sesion o que se vencio
function Cuenta.faltaSesion(texto)
	texto = texto or ''
	return texto:find('iniciar sesi', 1, true) ~= nil or texto:find('SIN_SESION', 1, true) ~= nil
end

-- ventana para entrar; hay que llamarla desde una tarea (postAsyncTask). Devuelve true si quedo la sesion.
function Cuenta.pedir(motivo)
	local listo = false
	LrFunctionContext.callWithContext('cuenta', function(context)
		local f = LrView.osFactory()
		local p = LrBinding.makePropertyTable(context)
		p.email, p.clave = '', ''
		p.mensaje = motivo or 'Para usar After RAW entrá con tu cuenta.'
		local share = LrView.share
		local contenido = f:column {
			bind_to_object = p, spacing = f:control_spacing(),
			f:static_text { title = LrView.bind 'mensaje', width_in_chars = 50, height_in_lines = 3 },
			f:row {
				f:static_text { title = 'Email:', width = share 'etiqueta', alignment = 'right' },
				f:edit_field { value = LrView.bind 'email', width_in_chars = 30, immediate = true },
			},
			f:row {
				f:static_text { title = 'Contraseña:', width = share 'etiqueta', alignment = 'right' },
				f:password_field { value = LrView.bind 'clave', width_in_chars = 30, immediate = true },
			},
			f:static_text { title = '¿Primera vez? Escribí tu email y una contraseña nueva y tocá «Crear cuenta». '
				.. 'Tenés 7 días gratis.', width_in_chars = 50, height_in_lines = 2 },
		}
		while true do
			local r = LrDialogs.presentModalDialog { title = TITULO, contents = contenido,
				actionVerb = 'Iniciar sesión', otherVerb = 'Crear cuenta', cancelVerb = 'Cancelar' }
			if r == 'cancel' then return end
			local email = (p.email or ''):gsub('^%s+', ''):gsub('%s+$', '')
			local clave = p.clave or ''
			if email == '' or clave == '' then
				p.mensaje = 'Completá el email y la contraseña.'
			else
				local _, problema, aviso = Cuenta.entrar(email, clave, r == 'ok' and 'iniciar' or 'crear')
				p.clave = ''
				if aviso then
					p.mensaje = aviso
				elseif problema then
					p.mensaje = string.sub(problema, 1, 300)
				else
					listo = true
					LrDialogs.showBezel('Sesión iniciada')
					return
				end
			end
		end
	end)
	return listo
end

-- antes de un comando que usa el servidor: si falta la sesion, abre la ventana para entrar
function Cuenta.asegurar()
	if not Comun.remoto() or Comun.conSesion() then return true end
	return Cuenta.pedir('Para usar After RAW entrá con tu cuenta (o creala, con 7 días gratis).')
end

return Cuenta
