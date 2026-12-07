-- The shop's clock follows its country. Merchants created before this change all carry the old
-- hard-coded default, so every row whose timezone is still that default and whose country says
-- otherwise is moved to the country's zone. A timezone the owner chose himself is left alone.
update merchants
   set timezone = case upper(country)
         when 'EG' then 'Africa/Cairo'
         when 'AE' then 'Asia/Dubai'
         when 'KW' then 'Asia/Kuwait'
         when 'QA' then 'Asia/Qatar'
         when 'BH' then 'Asia/Bahrain'
         when 'OM' then 'Asia/Muscat'
         when 'JO' then 'Asia/Amman'
         when 'IQ' then 'Asia/Baghdad'
         when 'MA' then 'Africa/Casablanca'
         when 'DZ' then 'Africa/Algiers'
         when 'TN' then 'Africa/Tunis'
         when 'LY' then 'Africa/Tripoli'
         when 'SD' then 'Africa/Khartoum'
         when 'TR' then 'Europe/Istanbul'
         when 'US' then 'America/New_York'
         when 'GB' then 'Europe/London'
         when 'EU' then 'Europe/Berlin'
         else timezone
       end,
       updated_at = updated_at
 where upper(country) in ('EG','AE','KW','QA','BH','OM','JO','IQ','MA','DZ','TN','LY','SD','TR','US','GB','EU')
   and (timezone is null or trim(timezone) = '' or timezone = 'Asia/Riyadh');
