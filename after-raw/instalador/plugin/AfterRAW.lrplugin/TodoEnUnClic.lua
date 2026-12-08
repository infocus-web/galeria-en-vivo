--[[ Extras de plugin > Todo en un clic
Rechaza las malas, edita, pasa a blanco y negro las repetidas, encuadra y rescata caras nitidas, con un solo
resumen y una confirmacion. La logica esta en TodoNucleo.lua (la comparte con "Rechazar fotos malas").
]]
local LrFunctionContext = import 'LrFunctionContext'
local todo = require 'TodoNucleo'

LrFunctionContext.postAsyncTaskWithContext('Todo en un clic', function(context) todo(context, 'todo') end)
