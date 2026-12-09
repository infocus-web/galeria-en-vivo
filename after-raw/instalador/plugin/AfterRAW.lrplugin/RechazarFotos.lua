--[[ Extras de plugin > Rechazar fotos malas
Solo el paso 1 de "Todo en un clic": busca fotos movidas, fuera de foco u ojos cerrados, muestra cuantas va a
rechazar con un deslizador de intensidad y, al confirmar, les pone la bandera X (coleccion "After RAW - Rechazadas").
Las dudosas van a "After RAW - Dudosas (revisar)" sin tocarlas. No borra nada. Logica en TodoNucleo.lua.
]]
local LrFunctionContext = import 'LrFunctionContext'
local todo = require 'TodoNucleo'

LrFunctionContext.postAsyncTaskWithContext('Rechazar fotos malas', function(context) todo(context, 'rechazar') end)
