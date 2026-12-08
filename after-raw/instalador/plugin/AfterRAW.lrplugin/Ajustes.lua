-- Seccion del plugin en Archivo > Gestor de plugins.
local LrBinding = import 'LrBinding'
local LrDialogs = import 'LrDialogs'
local LrFileUtils = import 'LrFileUtils'
local LrFunctionContext = import 'LrFunctionContext'
local LrPathUtils = import 'LrPathUtils'
local LrShell = import 'LrShell'
local LrView = import 'LrView'
local bind = LrView.bind
local share = LrView.share
local cargarPrefs = require 'Config'
local Comun = require 'Comun'

local CUENTA = 'Tu cuenta'

-- estado de lo aprendido que muestra el panel (se vuelve a leer despues de cada accion)
local function refrescar(props)
	props.resumenAprendido = Comun.resumen()
	if not props.remoto then
		props.hayAnterior = LrFileUtils.exists(LrPathUtils.child(Comun.carpetaAprendido(), 'modelo_anterior.pkl')) and true or false
	end
	local items = {}
	for _, evento in ipairs(Comun.eventos()) do items[#items + 1] = { title = evento, value = evento } end
	props.eventosItems = items
	props.hayEventos = #items > 0 and not props.ocupado
	if not props.eventoElegido or not props.hayEventos then props.eventoElegido = items[1] and items[1].value end
end

-- lee la linea CUENTA (o SIN_SESION) que imprime remoto.py
local function leerCuenta(props, salida)
	local c = Comun.linea(salida or '', 'CUENTA')
	if c then
		props.conSesion = true
		props.cuentaTexto = 'Sesión iniciada: ' .. (c[1] or '') .. '\nLicencia ' .. (c[2] or '')
			.. ((c[3] == 'no') and '. Renovala para seguir usando el plugin.' or '')
		props.hayAnterior = c[4] == 'si'
	elseif Comun.linea(salida or '', 'SIN_SESION') or not Comun.conSesion() then
		props.conSesion = false
		props.cuentaTexto = ''
		props.hayAnterior = false
	end
	props.sinSesion = not props.conSesion
end

-- pregunta al servidor como esta la cuenta (sin bloquear el panel)
local function actualizarCuenta(props)
	if not props.remoto or not Comun.conSesion() then
		leerCuenta(props, 'SIN_SESION')
		refrescar(props)
		return
	end
	LrFunctionContext.postAsyncTaskWithContext(CUENTA, function()
		props.cuentaTexto = 'Consultando tu cuenta...'
		local _, salida = Comun.python(cargarPrefs(), { Comun.script('remoto.py'), 'estado', Comun.carpetaAprendido() })
		local e = Comun.linea(salida, 'ERROR')
		leerCuenta(props, salida)
		if e then props.cuentaTexto = e[1] end
		refrescar(props)
	end)
end

-- iniciar sesion o crear la cuenta; email y contraseña viajan a Python en un archivo temporal que se borra enseguida
local function entrar(props, accionPython)
	LrFunctionContext.postAsyncTaskWithContext(CUENTA, function(context)
		LrDialogs.attachErrorDialogToFunctionContext(context)
		local email = (props.email or ''):gsub('^%s+', ''):gsub('%s+$', '')
		local clave = props.clave or ''
		if email == '' or clave == '' then
			LrDialogs.message(CUENTA, 'Completá el email y la contraseña.', nil, 'info')
			return
		end
		LrFileUtils.createAllDirectories(Comun.carpetaAprendido())
		local archivo = Comun.temporal('after_raw_c') .. '.txt'
		local fh = assert(io.open(archivo, 'w'))
		fh:write(email, '\n', clave)
		fh:close()
		props.clave = ''
		props.ocupado = true
		local _, salida = Comun.python(cargarPrefs(), { Comun.script('remoto.py'), accionPython, Comun.carpetaAprendido(), archivo })
		LrFileUtils.delete(archivo)
		props.ocupado = false
		local creada = Comun.linea(salida, 'CREADA')
		if Comun.linea(salida, 'ERROR') then
			LrDialogs.message(CUENTA, Comun.problema(salida), nil, 'critical')
		elseif creada and creada[1] == 'confirmar' then
			LrDialogs.message(CUENTA, 'Te mandamos un email a ' .. email .. ' para confirmar la cuenta.',
				'Abrilo (fijate en spam), tocá el enlace y después iniciá sesión acá.', 'info')
		elseif not Comun.linea(salida, 'CUENTA') then
			LrDialogs.message(CUENTA, Comun.problema(salida), nil, 'critical')
		end
		leerCuenta(props, salida)
		refrescar(props)
	end)
end

local function salir(props)
	LrFunctionContext.postAsyncTaskWithContext(CUENTA, function()
		if LrDialogs.confirm('¿Cerrar sesión?', 'Lo que aprendió queda guardado en tu cuenta.', 'Cerrar sesión', 'Cancelar') ~= 'ok' then
			return
		end
		local _, salida = Comun.python(cargarPrefs(), { Comun.script('remoto.py'), 'cerrar', Comun.carpetaAprendido() })
		leerCuenta(props, salida)
		refrescar(props)
	end)
end

-- pide confirmacion y corre aprender.py con una accion (volver / olvidar) mostrando una ventana de espera
local function accion(props, titulo, pregunta, detalle, verbo, argumentos)
	LrFunctionContext.postAsyncTaskWithContext(titulo, function(context)
		LrDialogs.attachErrorDialogToFunctionContext(context)
		if LrDialogs.confirm(pregunta, detalle, verbo, 'Cancelar') ~= 'ok' then return end
		local prefs = cargarPrefs()
		local espera = LrDialogs.showModalProgressDialog {
			title = titulo, caption = 'Puede tardar un par de minutos...', cannotCancel = true, functionContext = context,
		}
		local args = { Comun.script('aprender.py') }
		for _, a in ipairs(argumentos) do args[#args + 1] = a end
		local codigo, salida = Comun.python(prefs, args)
		espera:done()
		local r = Comun.linea(salida, 'MODELO')
		if codigo ~= 0 or not r then
			LrDialogs.message(titulo, Comun.problema(salida), nil, 'critical')
		elseif r[1] ~= 'si' and prefs.perfil == 'aprendido' then
			-- ya no queda nada aprendido: vuelve al perfil de fabrica
			prefs.perfil = prefs.perfilBase or 'janos4'
		end
		if props.remoto then actualizarCuenta(props) else refrescar(props) end
	end)
end

-- ---------------------------------------------------------------- estilos compartidos

local ESTILOS = 'Estilos de la comunidad'
local WEB_ESTILOS = 'pabloalderete.com/editor/estilos'

local function textoEstilo(prefs)
	if prefs.perfil ~= 'comunidad' then return '' end
	if prefs.estiloNombre then return 'Usando: ' .. prefs.estiloNombre end
	return 'Todavía no elegiste ningún estilo.'
end

local function elegirEstilo(props, prefs)
	LrFunctionContext.postAsyncTaskWithContext(ESTILOS, function(context)
		LrDialogs.attachErrorDialogToFunctionContext(context)
		local _, salida = Comun.python(prefs, { Comun.script('remoto.py'), 'estilos', Comun.carpetaAprendido() })
		if Comun.linea(salida, 'ERROR') then
			LrDialogs.message(ESTILOS, Comun.problema(salida), nil, 'critical')
			return
		end
		local lista = Comun.lineas(salida, 'ESTILO')
		if #lista == 0 then
			LrDialogs.message(ESTILOS, 'Todavía nadie compartió su estilo.',
				'Podés ser el primero con "Compartir mi estilo".', 'info')
			return
		end
		local p = LrBinding.makePropertyTable(context)
		local items, desc = {}, {}
		for _, e in ipairs(lista) do
			local id, nombre, autor, fotos, descripcion, mio = e[1], e[2], e[3], e[4], e[5], e[6]
			items[#items + 1] = { title = nombre .. ', de ' .. autor .. ' (' .. (fotos or '?') .. ' fotos)'
				.. (mio == 'mio' and ' - el tuyo' or ''), value = id }
			desc[id] = { nombre = nombre, texto = (descripcion ~= '' and descripcion) or 'Sin descripción.' }
		end
		p.elegido = (prefs.estiloId and desc[prefs.estiloId]) and prefs.estiloId or items[1].value
		p.descripcion = desc[p.elegido].texto
		p:addObserver('elegido', function() p.descripcion = desc[p.elegido] and desc[p.elegido].texto or '' end)
		local f = LrView.osFactory()
		local r = LrDialogs.presentModalDialog {
			title = ESTILOS,
			contents = f:column {
				bind_to_object = p,
				spacing = f:control_spacing(),
				f:static_text { title = 'Elegí el estilo con el que querés editar. Los ves con fotos en ' .. WEB_ESTILOS .. '.' },
				f:popup_menu { value = bind 'elegido', items = items, width_in_chars = 60 },
				f:static_text { title = bind 'descripcion', width_in_chars = 60, height_in_lines = 4 },
			},
			actionVerb = 'Usar este estilo',
		}
		if r == 'ok' and desc[p.elegido] then
			prefs.perfil = 'comunidad'
			prefs.estiloId = p.elegido
			prefs.estiloNombre = desc[p.elegido].nombre
			props.estiloTexto = textoEstilo(prefs)
		end
	end)
end

local function compartirEstilo(props, prefs)
	LrFunctionContext.postAsyncTaskWithContext(ESTILOS, function(context)
		LrDialogs.attachErrorDialogToFunctionContext(context)
		local p = LrBinding.makePropertyTable(context)
		p.nombre = prefs.miEstiloNombre or ''
		p.autor = prefs.miEstiloAutor or ''
		p.descripcion = prefs.miEstiloDescripcion or ''
		local f = LrView.osFactory()
		local r = LrDialogs.presentModalDialog {
			title = 'Compartir mi estilo',
			contents = f:column {
				bind_to_object = p,
				spacing = f:control_spacing(),
				f:static_text {
					title = 'Los demás suscriptores van a poder editar con lo que aprendió de tus ediciones. '
						.. 'Se comparte cómo editás, nunca tus fotos. Si después sigue aprendiendo, '
						.. 'volvé a compartirlo para actualizarlo.',
					width_in_chars = 60, height_in_lines = 3,
				},
				f:row {
					f:static_text { title = 'Nombre del estilo:', width = share 'etiquetaEstilo' },
					f:edit_field { value = bind 'nombre', width_in_chars = 30, immediate = true },
				},
				f:row {
					f:static_text { title = 'Tu nombre:', width = share 'etiquetaEstilo' },
					f:edit_field { value = bind 'autor', width_in_chars = 30, immediate = true },
				},
				f:row {
					f:static_text { title = 'Descripción:', width = share 'etiquetaEstilo' },
					f:edit_field { value = bind 'descripcion', width_in_chars = 40, height_in_lines = 3, immediate = true },
				},
			},
			actionVerb = 'Compartir',
		}
		if r ~= 'ok' then return end
		local limpiar = function(t) return ((t or ''):gsub('[\r\n\t]+', ' '):gsub('^%s+', ''):gsub('%s+$', '')) end
		local nombre, autor, descripcion = limpiar(p.nombre), limpiar(p.autor), limpiar(p.descripcion)
		if #nombre < 2 or #autor < 2 then
			LrDialogs.message('Compartir mi estilo', 'Completá el nombre del estilo y tu nombre.', nil, 'info')
			return
		end
		if #nombre > 60 or #autor > 60 or #descripcion > 400 then
			LrDialogs.message('Compartir mi estilo', 'El nombre puede tener hasta 60 letras y la descripción hasta 400.', nil, 'info')
			return
		end
		prefs.miEstiloNombre, prefs.miEstiloAutor, prefs.miEstiloDescripcion = nombre, autor, descripcion
		local archivo = Comun.temporal('after_raw_estilo') .. '.txt'
		local fh = assert(io.open(archivo, 'w'))
		fh:write(nombre, '\n', autor, '\n', descripcion)
		fh:close()
		local _, salida = Comun.python(prefs, { Comun.script('remoto.py'), 'publicar', Comun.carpetaAprendido(), archivo })
		if LrFileUtils.exists(archivo) then LrFileUtils.delete(archivo) end
		local ok = Comun.linea(salida, 'PUBLICADO')
		if ok then
			LrDialogs.message('Compartir mi estilo', 'Listo, tu estilo "' .. nombre .. '" ya está compartido.',
				'Aparece en ' .. WEB_ESTILOS .. ' y en "' .. ESTILOS .. '" del programa de los demás.', 'info')
		else
			LrDialogs.message('Compartir mi estilo', Comun.problema(salida), nil, 'critical')
		end
	end)
end

local function dejarDeCompartir(prefs)
	LrFunctionContext.postAsyncTaskWithContext(ESTILOS, function(context)
		LrDialogs.attachErrorDialogToFunctionContext(context)
		if LrDialogs.confirm('¿Dejar de compartir tu estilo?', 'Los demás ya no lo van a poder usar.', 'Dejar de compartir', 'Cancelar') ~= 'ok' then
			return
		end
		local _, salida = Comun.python(prefs, { Comun.script('remoto.py'), 'quitar', Comun.carpetaAprendido() })
		local q = Comun.linea(salida, 'QUITADO')
		if not q then
			LrDialogs.message(ESTILOS, Comun.problema(salida), nil, 'critical')
		else
			LrDialogs.message(ESTILOS, q[1] == 'si' and 'Listo, tu estilo ya no está compartido.' or 'No tenías ningún estilo compartido.', nil, 'info')
		end
	end)
end

local function seccionCuenta(f, props)
	return {
		title = CUENTA,
		bind_to_object = props,
		f:static_text {
			title = 'El plugin guarda lo que aprende de tus ediciones en tu cuenta. De tus fotos solo viajan '
				.. 'unos números (brillo, color...), nunca las imágenes.',
			width_in_chars = 80, height_in_lines = 2,
		},
		f:column {
			visible = bind 'sinSesion',
			spacing = f:control_spacing(),
			f:row {
				f:static_text { title = 'Email:', width = share 'etiquetaCuenta' },
				f:edit_field { value = bind 'email', width_in_chars = 30, immediate = true },
			},
			f:row {
				f:static_text { title = 'Contraseña:', width = share 'etiquetaCuenta' },
				f:password_field { value = bind 'clave', width_in_chars = 30, immediate = true },
			},
			f:row {
				f:static_text { title = '', width = share 'etiquetaCuenta' },
				f:push_button { title = 'Iniciar sesión', enabled = LrView.negativeOfKey 'ocupado',
					action = function() entrar(props, 'iniciar') end },
				f:push_button { title = 'Crear cuenta', enabled = LrView.negativeOfKey 'ocupado',
					action = function() entrar(props, 'crear') end },
			},
		},
		f:row {
			visible = bind 'conSesion',
			f:static_text { title = bind 'cuentaTexto', width_in_chars = 60, height_in_lines = 2 },
			f:push_button { title = 'Cerrar sesión', action = function() salir(props) end },
		},
	}
end

return {
	sectionsForTopOfDialog = function(f, props)
		local prefs = cargarPrefs()
		props.remoto = Comun.remoto()
		props.local_ = not props.remoto
		props.ocupado = false
		props.conSesion = props.remoto and Comun.conSesion()
		props.sinSesion = not props.conSesion
		props.cuentaTexto = props.conSesion and 'Consultando tu cuenta...' or ''
		refrescar(props)
		actualizarCuenta(props)

		local secciones = {}
		props.estiloTexto = textoEstilo(prefs)
		pcall(function() prefs:addObserver('perfil', function() props.estiloTexto = textoEstilo(prefs) end) end)
		if props.remoto then secciones[#secciones + 1] = seccionCuenta(f, props) end
		secciones[#secciones + 1] = {
			title = 'After RAW',
			bind_to_object = prefs,
			f:row {
				f:static_text { title = 'Estilo:', width = share 'etiqueta' },
				f:popup_menu {
					value = bind 'perfil',
					items = {
						{ title = 'Lo que aprendió de tus ediciones', value = 'aprendido' },
						{ title = 'Estilo After RAW (de fábrica)', value = 'janos4' },
						{ title = 'Estilo alternativo (de fábrica)', value = 'graicard' },
						{ title = 'Un estilo de la comunidad', value = 'comunidad' },
					},
				},
			},
			f:row {
				visible = props.remoto,
				f:static_text { title = '', width = share 'etiqueta' },
				f:static_text { title = LrView.bind { key = 'estiloTexto', object = props }, width_in_chars = 34 },
				f:push_button { title = 'Elegir estilo...', action = function() elegirEstilo(props, prefs) end },
			},
			f:row {
				f:static_text { title = 'Preset a aplicar encima:', width = share 'etiqueta' },
				f:edit_field { value = bind 'preset', width_in_chars = 30 },
			},
			f:row {
				f:static_text { title = '', width = share 'etiqueta' },
				f:static_text { title = 'Nombre exacto, como aparece en Revelar. Vacio = no aplicar ninguno.' },
			},
			f:row {
				f:static_text { title = 'Python:', width = share 'etiqueta' },
				f:edit_field { value = bind 'python', width_in_chars = 50 },
			},
			f:row {
				f:static_text { title = '', width = share 'etiqueta' },
				f:static_text { title = 'Lo completa el instalador. Si no: "python" (Windows), "python3" (Mac) o la ruta completa.' },
			},
		}
		secciones[#secciones + 1] = {
			title = 'Lo que aprendió de tus ediciones',
			bind_to_object = props,
			f:static_text {
				title = bind 'resumenAprendido',
				width_in_chars = 80,
				height_in_lines = 17,
			},
			f:row {
				f:push_button {
					title = 'Volver al modelo anterior',
					enabled = bind 'hayAnterior',
					action = function()
						accion(props, 'Volver al modelo anterior', '¿Volver al modelo anterior?',
							'Deshace el último aprendizaje (las fotos guardadas no se borran).', 'Volver',
							{ 'volver', Comun.carpetaAprendido() })
					end,
				},
				f:push_button {
					title = 'Abrir la carpeta',
					visible = bind 'local_',
					action = function()
						LrFileUtils.createAllDirectories(Comun.carpetaAprendido())
						LrShell.revealInShell(Comun.carpetaAprendido())
					end,
				},
			},
			f:row {
				f:static_text { title = 'Evento aprendido:' },
				f:popup_menu { value = bind 'eventoElegido', items = bind 'eventosItems', enabled = bind 'hayEventos', width_in_chars = 28 },
				f:push_button {
					title = 'Olvidar este evento',
					enabled = bind 'hayEventos',
					action = function()
						local evento = props.eventoElegido
						if evento then
							accion(props, 'Olvidar ' .. evento, '¿Olvidar "' .. evento .. '"?',
								'Borra lo que aprendió de ese evento y vuelve a aprender con los demás.', 'Olvidar',
								{ 'olvidar', Comun.carpetaAprendido(), evento })
						end
					end,
				},
			},
		}
		if props.remoto then
			secciones[#secciones + 1] = {
				title = 'Compartir tu estilo',
				bind_to_object = props,
				f:static_text {
					title = 'Compartí lo que aprendió de tus ediciones para que otros suscriptores editen con tu estilo. '
						.. 'Se ve en ' .. WEB_ESTILOS .. '.',
					width_in_chars = 80, height_in_lines = 2,
				},
				f:row {
					f:push_button { title = 'Compartir mi estilo...', enabled = bind 'conSesion',
						action = function() compartirEstilo(props, prefs) end },
					f:push_button { title = 'Dejar de compartir', enabled = bind 'conSesion',
						action = function() dejarDeCompartir(prefs) end },
				},
			}
		end
		return secciones
	end,
}
