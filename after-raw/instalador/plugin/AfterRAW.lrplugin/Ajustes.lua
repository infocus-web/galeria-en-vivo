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
local Cuenta = require 'Cuenta'

local CUENTA = 'Tu cuenta'
local SIN_CUENTA = 'Todavía no entraste con tu cuenta.'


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
			.. ((c[6] and c[6] ~= '-') and (' (alta: ' .. c[6] .. ')') or '')
			.. ((c[3] == 'no') and '. Renovala para seguir usando el plugin.' or '')
		props.hayAnterior = c[4] == 'si'
		props.hayAprendido = c[5] == 'si'
	elseif Comun.linea(salida or '', 'SIN_SESION') or not Comun.conSesion() then
		props.conSesion = false
		props.cuentaTexto = SIN_CUENTA
		props.hayAnterior = false
		props.hayAprendido = false
	end
	props.sinSesion = not props.conSesion
	props.cuentaCorta = props.conSesion and 'Sesión iniciada' or 'Sin iniciar sesión'
	props.botonCuenta = props.conSesion and 'Cerrar sesión' or 'Entrar o crear cuenta...'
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

-- abre la ventana de cuenta (Cuenta.pedir): primero pregunta si ya tiene cuenta o es nuevo
local function entrar(props)
	LrFunctionContext.postAsyncTaskWithContext(CUENTA, function(context)
		LrDialogs.attachErrorDialogToFunctionContext(context)
		props.ocupado = true
		Cuenta.pedir()
		props.ocupado = false
		actualizarCuenta(props)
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
local WEB_ESTILOS = 'afterraw.app/estilos'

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
			-- 2026-12-13 (Pablo: "no me muestra donde"): el texto de abajo no siempre se ve; se ofrece abrir la pagina
			local r = LrDialogs.confirm('Listo, tu estilo "' .. nombre .. '" ya está compartido en ' .. WEB_ESTILOS .. '.',
				'Ahí lo ven todos, y también en "' .. ESTILOS .. '" del programa de los demás.', 'Ver en la web', 'Cerrar')
			if r == 'ok' then (import 'LrHttp').openUrlInBrowser('https://' .. WEB_ESTILOS) end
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

-- ---------------------------------------------------------------- exportar / importar el perfil

local PERFIL = 'Mi perfil de After RAW'

local function exportarPerfil(props)
	LrFunctionContext.postAsyncTaskWithContext(PERFIL, function(context)
		LrDialogs.attachErrorDialogToFunctionContext(context)
		local archivo = LrDialogs.runSavePanel {
			title = 'Exportar mi perfil', label = 'Guardar como:', requiredFileType = 'afterraw',
			initialDirectory = LrPathUtils.getStandardFilePath('documents'),
		}
		if not archivo then return end
		if LrPathUtils.extension(archivo):lower() ~= 'afterraw' then archivo = archivo .. '.afterraw' end
		local espera = LrDialogs.showModalProgressDialog {
			title = 'Exportar mi perfil', caption = 'Guardando lo que aprendió de tus ediciones...',
			cannotCancel = true, functionContext = context,
		}
		local _, salida = Comun.python(cargarPrefs(), { Comun.script('remoto.py'), 'exportar', Comun.carpetaAprendido(), archivo })
		espera:done()
		local r = Comun.linea(salida, 'EXPORTADO')
		if not r then
			LrDialogs.message(PERFIL, Comun.problema(salida), nil, 'critical')
		else
			LrDialogs.message('Perfil exportado',
				'Se guardó lo que aprendió de ' .. r[1] .. ' fotos (' .. r[2] .. ' eventos) en:\n' .. archivo
				.. '\n\nPara usarlo en otra computadora o pasárselo a otra persona: copiá ese archivo y, '
				.. 'allá, usá «Importar perfil...». El archivo no lleva tus fotos, ni tu correo, ni tu contraseña.',
				'info')
			LrShell.revealInShell(archivo)
		end
	end)
end

local function importarPerfil(props)
	LrFunctionContext.postAsyncTaskWithContext(PERFIL, function(context)
		LrDialogs.attachErrorDialogToFunctionContext(context)
		local elegidos = LrDialogs.runOpenPanel {
			title = 'Importar perfil', prompt = 'Importar', allowsMultipleSelection = false,
			canChooseFiles = true, canChooseDirectories = false, fileTypes = 'afterraw',
		}
		if not elegidos or not elegidos[1] then return end
		if LrDialogs.confirm('¿Importar este perfil?',
				'Lo que trae el archivo se suma a lo que ya aprendió de tus ediciones y After RAW vuelve a aprender. '
				.. 'Si después no te convence, usá «Volver al modelo anterior».', 'Importar', 'Cancelar') ~= 'ok' then
			return
		end
		local prefs = cargarPrefs()
		local espera = LrDialogs.showModalProgressDialog {
			title = 'Importar perfil', caption = 'Sumando el perfil y volviendo a aprender. Puede tardar un par de minutos...',
			cannotCancel = true, functionContext = context,
		}
		local _, salida = Comun.python(prefs, { Comun.script('remoto.py'), 'importar', Comun.carpetaAprendido(), elegidos[1] })
		espera:done()
		local r = Comun.linea(salida, 'IMPORTADO')
		local m = Comun.linea(salida, 'MODELO')
		if not r or not m then
			LrDialogs.message(PERFIL, Comun.problema(salida), nil, 'critical')
		else
			if m[1] == 'si' then prefs.perfil = 'aprendido' end
			LrDialogs.message('Perfil importado',
				'Se sumaron ' .. r[1] .. ' fotos de ' .. r[2] .. ' eventos. Desde ahora After RAW edita con lo aprendido '
				.. '(Estilo: «Lo que aprendió de tus ediciones»).', 'info')
		end
		actualizarCuenta(props)
	end)
end

local function seccionCuenta(f, props)
	return {
		title = CUENTA,
		synopsis = bind 'cuentaCorta',
		bind_to_object = props,
		f:static_text {
			title = 'Con tu cuenta, After RAW guarda lo que aprende de tus ediciones. De tus fotos solo viajan '
				.. 'unos números (brillo, color...), nunca las imágenes.',
			width_in_chars = 80, height_in_lines = 2,
		},
		-- una sola fila: el texto y el boton cambian segun haya sesion o no (asi nunca se contradicen)
		f:row {
			f:static_text { title = bind 'cuentaTexto', width_in_chars = 60, height_in_lines = 2 },
			f:push_button { title = bind 'botonCuenta', enabled = LrBinding.negativeOfKey 'ocupado',
				action = function() if props.conSesion then salir(props) else entrar(props) end end },
		},
	}
end

-- una linea gris que explica para que sirve cada seccion
local function explicacion(f, texto, lineas)
	return f:static_text { title = texto, width_in_chars = 80, height_in_lines = lineas or 1 }
end

return {
	sectionsForTopOfDialog = function(f, props)
		local prefs = cargarPrefs()
		props.remoto = Comun.remoto()
		props.local_ = not props.remoto
		props.ocupado = false
		props.conSesion = props.remoto and Comun.conSesion()
		props.sinSesion = not props.conSesion
		props.cuentaTexto = props.conSesion and 'Consultando tu cuenta...' or SIN_CUENTA
		props.cuentaCorta = props.conSesion and 'Sesión iniciada' or 'Sin iniciar sesión'
		props.botonCuenta = props.conSesion and 'Cerrar sesión' or 'Entrar o crear cuenta...'
		refrescar(props)
		actualizarCuenta(props)

		local secciones = {}
		props.estiloTexto = textoEstilo(prefs)
		props.hayComunidad = prefs.perfil == 'comunidad'
		pcall(function() prefs:addObserver('perfil', function()
			props.estiloTexto = textoEstilo(prefs)
			props.hayComunidad = prefs.perfil == 'comunidad'
		end) end)
		if props.remoto then secciones[#secciones + 1] = seccionCuenta(f, props) end

		secciones[#secciones + 1] = {
			title = 'Cómo edita After RAW',
			bind_to_object = prefs,
			explicacion(f, 'Elegí con qué estilo edita tus fotos y qué ajuste se aplica al final, encima de la edición.'),
			f:row {
				f:static_text { title = 'Estilo:', width = share 'etiqueta' },
				f:popup_menu {
					value = bind 'perfil', width_in_chars = 40,
					items = {
						{ title = 'Lo que aprendió de tus ediciones', value = 'aprendido' },
						{ title = 'Estilo After RAW (de fábrica)', value = 'janos4' },
						{ title = 'Estilo alternativo (de fábrica)', value = 'graicard' },
						{ title = 'Un estilo de la comunidad', value = 'comunidad' },
					},
				},
			},
			f:row {
				visible = LrView.bind { key = 'hayComunidad', object = props },
				f:static_text { title = '', width = share 'etiqueta' },
				f:static_text { title = LrView.bind { key = 'estiloTexto', object = props }, width_in_chars = 34 },
				f:push_button { title = 'Elegir estilo...', action = function() elegirEstilo(props, prefs) end },
			},
			f:row {
				f:static_text { title = 'Ajuste final:', width = share 'etiqueta' },
				f:popup_menu { value = bind 'preset', items = (Comun.opcionesPreset(prefs.preset)), width_in_chars = 40 },
			},
			f:row {
				f:static_text { title = '', width = share 'etiqueta' },
				f:static_text { title = '«' .. Comun.PRESET_RETOQUE .. '» es el retoque de After RAW. También podés elegir uno de tus ajustes.' },
			},
			f:row {
				f:static_text { title = 'Intensidad:', width = share 'etiqueta' },
				f:slider { value = bind 'intensidad', min = 0, max = 100, integral = true, width = 200 },
				f:static_text { title = LrView.bind { key = 'intensidad', transform = function(v)
					return string.format('%d %%', math.floor((tonumber(v) or 100) + 0.5)) end }, width_in_chars = 6 },
			},
			f:row {
				f:static_text { title = '', width = share 'etiqueta' },
				f:static_text { title = 'Cuánto cambia After RAW cada foto en «Todo en un clic» (exposición, tono y balance por la piel). '
					.. 'Tu ajuste final se aplica siempre entero.', width_in_chars = 60, height_in_lines = 2 },
			},
		}

		local aprendido = {
			title = 'Lo que aprendió de tus ediciones',
			bind_to_object = props,
			explicacion(f, 'After RAW aprende de las fotos que editás vos (con «Aprender de este evento»). Acá ves cómo va.'),
			f:static_text { title = bind 'resumenAprendido', width_in_chars = 80, height_in_lines = 12 },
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
		secciones[#secciones + 1] = aprendido

		if props.remoto then
			secciones[#secciones + 1] = {
				title = 'Llevar o pasar tu perfil',
				bind_to_object = props,
				explicacion(f, 'Guardá en un archivo lo que aprendió (para otra computadora o para otra persona), '
					.. 'o sumá el perfil que te pasaron.'),
				f:row {
					f:push_button { title = 'Exportar mi perfil...', enabled = bind 'hayAprendido',
						action = function() exportarPerfil(props) end },
					f:push_button { title = 'Importar perfil...', enabled = bind 'conSesion',
						action = function() importarPerfil(props) end },
				},
				explicacion(f, '«Exportar» se activa cuando ya aprendió de tus ediciones. El archivo no lleva fotos, ni tu correo, ni tu contraseña.'),
			}
			secciones[#secciones + 1] = {
				title = 'Compartir tu estilo',
				bind_to_object = props,
				explicacion(f, 'Publicá lo que aprendió para que otros suscriptores editen con tu estilo. Se ve en '
					.. WEB_ESTILOS .. '.'),
				f:row {
					f:push_button { title = 'Compartir mi estilo...', enabled = bind 'conSesion',
						action = function() compartirEstilo(props, prefs) end },
					f:push_button { title = 'Dejar de compartir', enabled = bind 'conSesion',
						action = function() dejarDeCompartir(prefs) end },
				},
			}
		end

		secciones[#secciones + 1] = {
			title = 'Avanzado (no hace falta tocar nada)',
			synopsis = 'Lo completa el instalador',
			bind_to_object = prefs,
			explicacion(f, 'Solo si te lo pide soporte.'),
			f:row {
				f:static_text { title = 'Python:', width = share 'etiqueta' },
				f:edit_field { value = bind 'python', width_in_chars = 50 },
			},
		}
		return secciones
	end,
}
