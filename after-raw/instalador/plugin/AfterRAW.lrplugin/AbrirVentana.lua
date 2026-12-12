--[[ Extras de plugin > Abrir After RAW…
Abre la ventana única con pestañas (Ventana.lua). Mientras está abierta no se toca nada: solo "Ejecutar"
llama a "Todo en un clic", que antes de aplicar muestra su resumen y pide confirmación.
]]
local LrFunctionContext = import 'LrFunctionContext'
local abrir = require 'Ventana'

LrFunctionContext.postAsyncTaskWithContext('After RAW', function(context) abrir(context) end)
