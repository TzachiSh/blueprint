create trigger records_closed before insert on records for each row begin
    signal sqlstate '45000' set message_text = 'a newer Blueprint keeps this database. Start that one';
end
